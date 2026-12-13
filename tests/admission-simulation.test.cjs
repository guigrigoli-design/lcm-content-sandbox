"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {createHash,randomUUID}=require("node:crypto"),{DatabaseSync}=require("node:sqlite");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFile}=require("node:child_process"),run=require("node:util").promisify(execFile);
const {createAdmissionSimulation}=require("../tools/content-review/admission-simulation-local.cjs");
const {prepareTransfer,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const journal=require.resolve("../tools/content-review/admission-journal-local.cjs");
const {hash,files}=require(journal);
const fixture=require("../tools/admin-center/fixtures.js");
const person=()=>({userId:randomUUID(),sessionId:randomUUID(),active:true,sessionValid:true,role:"administrator",aal:"aal2"});
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"admission-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const actors={author:person(),reviewer:person(),executor:person(),reconciler:person()};
  const {author,reviewer,executor,reconciler}=actors;
  const id=randomUUID(),draftId=randomUUID(),baseSha="b".repeat(40);
  const studentDigest=studentFingerprint(fixture.data.ic.students[1]);
  const input={index:1,studentDigest,domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[1]};
  const proposal={...prepareTransfer({...fixture,...input}),actorId:author.userId,baseSha,
    syntheticOnly:true,admissionEffective:false,deployEnabled:false};
  const fileDigests=Object.fromEntries(files.map(k=>[k,hash(proposal.proposedFiles[k])]));
  const {history,counts,changes}=proposal;
  const contentDigest=hash({input,evidence:{history,counts,changes,fileDigests}});
  const meta={version:2,baseSha,contentDigest};
  const q={...meta,status:"found",kind:"admission",id,draftId,relationship:"author",lifecycleRevision:0,
    reviewerId:reviewer.userId,inspection:{...meta,status:"found",id:draftId,studentDigest,proposal,input}};
  const h={status:"found",id:draftId,archived:false,baseSha,studentDigest,lifecycleRevision:0,versions:[meta]};
  const evidenceHash=createHash("sha256").update(["lcm-review-decision-v1",id,"admission",draftId,2,0,baseSha,
    contentDigest,reviewer.userId].join("|")).digest("hex");
  const d={status:"decided",id,decision:"approve",reasonCode:"verified_content",decisionId:randomUUID(),
    reviewerId:reviewer.userId,baseSha,evidenceHash};
  const grants=Object.fromEntries(files.map(k=>[k,randomUUID()]));
  const f={q,d,h,actors,grants,dir,head:baseSha,allowed:true,proposal,id};
  const config={mode:"local-test",queue:{inspect:async()=>structuredClone(q)},decisions:{status:async()=>structuredClone(d)},
    lifecycle:{history:async()=>structuredClone(h)},verifySession:async k=>actors[k],assignment:async k=>grants[k],
    readHead:async()=>f.head,readSnapshot:async()=>({...structuredClone(fixture),sha:baseSha,stage:"local-rehearsal",schema:"three-domains-v1"}),
    authorize:g=>{f.onCheck?.();return f.allowed&&g.digest===f.digest&&g.id===id&&g.decisionId===d.decisionId&&
      (g.action==="simulateAdmission"?g.userId===executor.userId:g.action==="reconcileAdmission"&&g.userId===reconciler.userId);}};
  f.open=()=>{const s=createAdmissionSimulation(config,dir);t.after(()=>s.close());return s;};
  f.sim=f.open();
  f.ready=async()=>{
    f.plan=await f.sim.preview({id,bearer:"reviewer"});
    f.digest=f.plan.digest;f.input={id,digest:f.digest,bearer:"executor"};
    f.audit={...f.input,bearer:"reconciler"};
    f.proof=(await f.sim.view(f.input)).proof;
    return f;
  };
  f.db=fn=>{const db=new DatabaseSync(path.join(dir,"admission.sqlite"));try{return fn(db);}finally{db.close();}};
  return f;
}

test("approval alone is insufficient and the two reviewer appointments remain mandatory",async t=>{
  const f=setup(t);
  const plan=await f.sim.preview({id:f.id,bearer:"reviewer"});
  await assert.rejects(f.sim.view({id:f.id,digest:plan.digest,bearer:"executor"}),/FORBIDDEN/);
  await f.ready();
  await assert.rejects(f.sim.view({...f.input,bearer:"author"}),/FORBIDDEN/);
  await assert.rejects(f.sim.view({...f.input,bearer:"reviewer"}),/FORBIDDEN/);
  await assert.rejects(f.sim.view(f.input,true),/FORBIDDEN/);
  f.grants[files[1]]=randomUUID();
  await assert.rejects(f.sim.simulate(f.input,f.proof),/FORBIDDEN/);
  delete f.grants[files[0]];
  await assert.rejects(f.sim.preview({id:f.id,bearer:"reviewer"}),/FORBIDDEN/);
});
for(const [name,change] of Object.entries({
  returned:f=>f.d.decision="return",withdrawn:f=>f.allowed=false,head:f=>f.head="d".repeat(40),
  archived:f=>f.h.archived=true,version:f=>f.h.versions[0].version=3,approval:f=>f.d.evidenceHash="0".repeat(64),
  session:f=>f.actors.executor.sessionId=randomUUID(),student:f=>f.q.inspection.input.index=0,
  partial:f=>delete f.proposal.proposedFiles[files[0]],modified:f=>f.proposal.proposedFiles[files[1]][0].name="Other"
}))test("admission rechecks "+name+" before reservation",async t=>{
  const f=await setup(t).ready();change(f);
  await assert.rejects(f.sim.simulate(f.input,f.proof));
  f.db(db=>assert.equal(db.prepare("SELECT count(*) n FROM transfers").get().n,0));
});
test("two connections contend, exactly one pair commits and independent check survives restart",async t=>{
  const f=await setup(t).ready(),other=f.open(),before=structuredClone(fixture);
  const results=await Promise.allSettled([f.sim.simulate(f.input,f.proof),other.simulate(f.input,f.proof)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  assert.deepEqual(results.find(x=>x.status==="fulfilled").value,{kind:"simulation-only",status:"completed",files:2,published:false});
  assert.deepEqual(fixture,before);f.sim.close();other.close();
  const s=f.open(),view=await s.view(f.audit,true);
  assert.equal(view.reason,"PAIR_CONFIRMED");
  await assert.rejects(s.reconcile(f.audit,view.proof,"FAILURE_CONFIRMED"));
  await s.reconcile(f.audit,view.proof,view.reason);
  await assert.rejects(s.reconcile(f.audit,view.proof,view.reason));s.close();
  const last=f.open();assert.equal((await last.view(f.audit,true)).status,"reviewed");
  await assert.rejects(last.simulate(f.input,f.proof));
  assert(!fs.readFileSync(path.join(f.dir,"admission.sqlite")).includes(Buffer.from(fixture.data.ic.students[1].name)));
});
test("failure of the second write rolls back the first and consumes the reservation",async t=>{
  const f=await setup(t).ready();
  f.db(db=>db.exec("CREATE TRIGGER fault BEFORE INSERT ON receipts WHEN NEW.path='data_researchers.json' BEGIN SELECT RAISE(ABORT,'fault'); END"));
  await assert.rejects(f.sim.simulate(f.input,f.proof),/PAIR_NOT_CONFIRMED/);
  f.db(db=>assert.equal(db.prepare("SELECT count(*) n FROM receipts").get().n,0));
  const s=f.open(),view=await s.view(f.audit,true);
  assert.equal(view.status,"failed");assert.equal(view.files,0);
  await s.reconcile(f.audit,view.proof,"FAILURE_CONFIRMED");
  await assert.rejects(s.simulate(f.input,f.proof));
});
test("missing receipt after completion cannot be certified",async t=>{
  const f=await setup(t).ready();
  await f.sim.simulate(f.input,f.proof);
  const view=await f.sim.view(f.audit,true);
  f.db(db=>db.exec("DELETE FROM receipts WHERE path='data_ic.json'"));
  await assert.rejects(f.sim.reconcile(f.audit,view.proof,view.reason),/INCONSISTENT_PAIR/);
});
test("two processes with different proposals on the same base cannot overwrite each other",async t=>{
  const f=await setup(t).ready();
  const child='const j=require(process.argv[1]).openJournal(process.argv[2]);'+
    'try{j.apply(JSON.parse(process.argv[3]),process.argv[4],JSON.parse(process.argv[5]));console.log("ok")}'+
    'catch(e){console.log(e.message)}finally{j.close()}';
  const start=async plan=>(await run(process.execPath,["-e",child,journal,f.dir,JSON.stringify(plan),randomUUID(),
    JSON.stringify(f.proposal.proposedFiles)])).stdout.trim();
  const results=await Promise.all([start(f.plan),start({...f.plan,digest:hash("alternative")})]);
  assert.deepEqual(results.sort(),["BASE_RESERVED","ok"]);
  f.db(db=>assert.equal(db.prepare("SELECT count(*) n FROM receipts").get().n,2));
});
test("exit after the first simulated file leaves an interrupted reservation and no partial receipt",async t=>{
  const f=await setup(t).ready();
  // Exit from a synthetic document's serialization, inside the real second write.
  const child='const j=require(process.argv[1]).openJournal(process.argv[2]);'+
    'const proposed=JSON.parse(process.argv[5]);proposed["data_researchers.json"].toJSON=()=>process.exit(71);'+
    'j.apply(JSON.parse(process.argv[3]),process.argv[4],proposed)';
  await assert.rejects(run(process.execPath,["-e",child,journal,f.dir,JSON.stringify(f.plan),f.actors.executor.userId,
    JSON.stringify(f.proposal.proposedFiles)]),e=>e.code===71);
  f.sim.close();
  const s=f.open(),view=await s.view(f.audit,true);
  assert.equal(view.status,"interrupted");assert.equal(view.files,0);
  await assert.rejects(s.simulate(f.input,f.proof));
  await s.reconcile(f.audit,view.proof,"INTERRUPTION_CONFIRMED");
  assert.equal((await s.view(f.audit,true)).status,"reviewed");
  await assert.rejects(s.simulate(f.input,f.proof));
});
test("an archive during the permission round trip cancels before reserving",async t=>{
  const f=await setup(t).ready();f.onCheck=()=>{f.h.archived=true;};
  await assert.rejects(f.sim.simulate(f.input,f.proof),/STALE_EVIDENCE/);
  f.db(db=>assert.equal(db.prepare("SELECT count(*) n FROM transfers").get().n,0));
});
test("a live owner cannot be classified as an interrupted operation",async t=>{
  const f=await setup(t).ready();
  const owner=new DatabaseSync(path.join(f.dir,"admission-activity.sqlite"));
  try{
    owner.exec("BEGIN IMMEDIATE");
    f.db(db=>db.prepare("INSERT INTO transfers(digest,base,executor,state) VALUES (?,?,?,'reserved')")
      .run(f.digest,f.head,hash(f.actors.executor.userId)));
    await assert.rejects(f.sim.view(f.audit,true),/BUSY/);
  }finally{owner.close();}
  assert.equal((await f.sim.view(f.audit,true)).status,"interrupted");
});
