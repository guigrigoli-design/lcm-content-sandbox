"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {DatabaseSync}=require("node:sqlite");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {verifyApproval}=require("../tools/content-review/approval-contract.cjs");
const {repository}=require("../tools/content-review/simulation-scope.cjs");
const {createEditorialSimulation}=require("../tools/content-review/editorial-simulation-local.cjs");
const {createGovernedSimulator,createSimulator,createPersistentSimulator}=require("../tools/content-review/simulate-approved.cjs");
const data=require("./fixtures/content-sandbox.json");
const hash=s=>createHash("sha256").update(s).digest("hex");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=n=>({userId:id(n),sessionId:id(n+10),role:"administrator",active:true,sessionValid:true,aal:"aal2"});
function sample(type="news"){
  const file="data_"+type+".json",content=JSON.stringify(data[type]),baseSha="a".repeat(40);
  const contentDigest=hash(content);
  const evidenceHash=hash([ "lcm-review-decision-v1",id(1),"editorial",id(2),2,3,baseSha,contentDigest,id(4) ].join("|"));
  return {repository,id:id(1),baseSha,path:file,content,authorId:id(3),reviewerId:id(4),decisionId:id(5),
    status:"approved",approvedDigest:hash(JSON.stringify({path:file,baseSha,content})),
    review:{kind:"editorial",draftId:id(2),version:2,lifecycleRevision:3,contentDigest,evidenceHash,reasonCode:"verified_content"}};
}
function setup(t,type){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"contract-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const p=sample(type),actors={author:actor(3),reviewer:actor(4),executor:actor(6),manager:actor(7),reconciler:actor(8)};
  const state={dir,p,actors,permission:null};
  const config={mode:"local-test",repository,clock:()=>100,verifySession:k=>actors[k],
    readProposal:()=>p,readHead:()=>p.baseSha,participants:()=>actors,
    authorizeGovernance:g=>g.action==="confirmApproval"?g.userId===actors.reviewer.userId:g.userId===actors.manager.userId,
    authorizeReconciliation:g=>g.userId===actors.reconciler.userId,
    authorize:g=>g.approval===state.permission&&g.repository===repository&&g.userId===actors.executor.userId,
    query:async(sql,params)=>{
      assert.equal(params[4],p.id);
      const {draftId,version,lifecycleRevision,contentDigest,evidenceHash}=p.review;
      const common={version,baseSha:p.baseSha,contentDigest};
      const q={...common,status:"found",id:p.id,relationship:"author",kind:"editorial",reviewerId:p.reviewerId,draftId,
        lifecycleRevision,payload:{...common,status:"found",id:draftId,path:p.path,content:p.content}};
      const decision={id:p.id,decisionId:p.decisionId,reviewerId:p.reviewerId,baseSha:p.baseSha,
        status:"decided",reasonCode:"verified_content",decision:"approve",evidenceHash};
      const history={id:draftId,status:"found",archived:false,path:p.path,baseSha:p.baseSha,lifecycleRevision,versions:[common]};
      return {rows:[{q,history,decision}]};
    }};
  const open=(direct=false)=>{
    const sim=direct?createGovernedSimulator(config,dir):createEditorialSimulation(config,dir);
    t.after(()=>sim.close());return sim;
  };
  const appoint=async sim=>{
    for(const [person,role] of [["reviewer","approve"],["executor","simulate"],["reconciler","reconcile"]])
      await sim.governance.appoint({bearer:"manager",subjectId:actors[person].userId,role,path:p.path,starts:1,ends:999});
  };
  return Object.assign(state,{config,open,appoint,input:{id:p.id,digest:p.approvedDigest}});
}
for(const type of ["news","events"])test("shared approval and separate execution grant for "+type,async t=>{
  const f=setup(t,type),sim=f.open();
  await f.appoint(sim);
  const plan=await sim.preview({id:f.p.id,bearer:"reviewer"});
  assert.equal(plan.repository,repository);
  assert.equal(plan.approval,verifyApproval(f.p,f.p.id,f.input.digest));
  await sim.governance.confirmApproval({...f.input,bearer:"reviewer"});
  await assert.rejects(sim.simulate({...f.input,bearer:"executor"}),/FORBIDDEN/);
  f.permission=plan.approval;
  const {grant}=await sim.executorView({id:f.p.id,bearer:"executor"});
  const run=await sim.simulate({...f.input,bearer:"executor"},grant);
  assert.equal(run.published,false);assert.equal(run.stages.length,10);
  sim.close();
  const next=f.open(true);
  assert.deepEqual(next.history(f.input.digest),run.stages);
  await assert.rejects(next.simulate({...f.input,bearer:"executor"}),/DUPLICATE_OR_PENDING/);
});
for(const [reason,change] of Object.entries({
  repository:p=>p.repository+="-other",missing:p=>delete p.review,version:p=>p.review.version++,
  revision:p=>p.review.lifecycleRevision++,content:p=>p.content+=" ",reviewer:p=>p.reviewerId=id(99),
  draft:p=>p.review.draftId=id(98),decision:p=>p.review.reasonCode="changes_required",
  extra:p=>p.review.comment="synthetic",evidence:p=>p.review.evidenceHash="0".repeat(64),
  head:p=>p.baseSha="c".repeat(40),category:p=>p.path="data_ic.json"
}))test("both governed checks reject mismatched "+reason,async t=>{
  const f=setup(t),sim=f.open(true);
  await f.appoint(sim);
  f.permission=verifyApproval(f.p,f.p.id,f.input.digest);change(f.p);
  await assert.rejects(sim.governance.confirmApproval({...f.input,bearer:"reviewer"}),/INVALID_APPROVAL/);
  await assert.rejects(sim.simulate({...f.input,bearer:"executor"}),/INVALID_APPROVAL|INTEGRITY/);
  assert.deepEqual(sim.history(f.input.digest),[]);
});
test("confirmation rechecks the decision after the governance callback",async t=>{
  const f=setup(t);
  f.config.authorizeGovernance=g=>{if(g.action==="confirmApproval")f.p.decisionId=id(90);return true;};
  const sim=f.open(true);await f.appoint(sim);
  await assert.rejects(sim.governance.confirmApproval({...f.input,bearer:"reviewer"}),/INVALID_APPROVAL/);
  f.p.decisionId=id(5);
  f.permission=verifyApproval(f.p,f.p.id,f.input.digest);
  await assert.rejects(sim.simulate({...f.input,bearer:"executor"}),/FORBIDDEN/);
});
test("legacy confirmations stay intact but cannot authorize a new operation",async t=>{
  const f=setup(t),sim=f.open(true);await f.appoint(sim);
  const {p}=f;
  const db=new DatabaseSync(path.join(f.dir,"governed.sqlite"));
  try{
    const old=[p.id,p.approvedDigest,p.path,p.authorId,p.reviewerId,p.decisionId];
    for(const fields of [old,[...old,p.review]])
      db.prepare("INSERT INTO confirmations SELECT ?,id,100 FROM appointments WHERE role='approve'").run(hash(JSON.stringify(fields)));
    f.permission=verifyApproval(p,p.id,p.approvedDigest);
    await assert.rejects(sim.simulate({...f.input,bearer:"executor"}),/FORBIDDEN/);
    assert.equal(db.prepare("SELECT count(*) n FROM confirmations").get().n,2);
    assert.deepEqual(sim.history(p.approvedDigest),[]);
  }finally{db.close();}
});
test("reject a foreign adapter or journal without relabelling it",t=>{
  const f=setup(t);
  assert.throws(()=>createEditorialSimulation({...f.config,repository:"other"},f.dir),/LOCAL_ONLY/);
  f.open().close();
  const db=new DatabaseSync(path.join(f.dir,"governed.sqlite"));
  try{
    db.exec("UPDATE simulation_scope_v1 SET repository='other'");
    assert.throws(()=>f.open(),/JOURNAL_UNAVAILABLE/);
    assert.equal(db.prepare("SELECT repository FROM simulation_scope_v1").get().repository,"other");
  }finally{db.close();}
});
if(createSimulator&&createPersistentSimulator)test("legacy site modes cannot take a governed proposal",async t=>{
  const f=setup(t);f.config.authorize=()=>true;
  for(const make of [createSimulator,createPersistentSimulator]){
    const sim=make(f.config,f.dir);
    try{await assert.rejects(sim.simulate({...f.input,bearer:"executor"}),/INVALID_APPROVAL/);}
    finally{sim.close?.();}
  }
});
test("independent reconciliation keeps evidence and rejects a changed view",async t=>{
  const f=setup(t,"events");
  let reads=0;
  f.config.readHead=()=>{if(++reads===4)throw Error("interrupted");return f.p.baseSha;};
  const sim=f.open(true);await f.appoint(sim);
  await sim.governance.confirmApproval({...f.input,bearer:"reviewer"});
  f.permission=verifyApproval(f.p,f.p.id,f.input.digest);
  await assert.rejects(sim.simulate({...f.input,bearer:"executor"}),/RECONCILIATION_REQUIRED/);
  const {digest}=f.input,stages=sim.history(digest);
  assert.equal(stages.at(-1),"reconciliation_required_commit");
  sim.close();
  const next=f.open(true);
  await assert.rejects(next.reviewView({digest,bearer:"executor"}),/FORBIDDEN/);
  const view=await next.reviewView({digest,bearer:"reconciler"});
  assert.deepEqual(view.stages,stages);
  const input={digest,snapshot:view.snapshot,bearer:"reconciler",reason:"FAILURE_CONFIRMED"};
  await assert.rejects(next.reconcile(input,"0".repeat(64)),/REVIEW_BLOCKED/);
  assert.equal((await next.reconcile(input,view.binding)).status,"reviewed");
  assert.deepEqual(next.history(digest),stages);
  await assert.rejects(next.simulate({...f.input,bearer:"executor"}),/DUPLICATE_OR_PENDING/);
});
