"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createHash,randomUUID}=require("node:crypto");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {harness}=require("./fixtures/editorial-simulation.cjs");
const hash=x=>createHash("sha256").update(x).digest("hex");
function setup(t,type="news") {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"simulation-contract-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const f=harness(dir,async(sql,args)=>{
    assert.ok(sql.startsWith("select ") && !sql.includes(";"));
    assert.deepEqual(args,[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId,id]);
    return {rows:[structuredClone({q,history,decision})]};
  });
  const {author,reviewer}=f.actors,id=randomUUID(),draftId=randomUUID(),baseSha=f.head;
  const lang={pt:"Texto",en:"Text",es:"Texto"};
  const content=JSON.stringify([type==="news"?{title:lang,desc:lang,image:"sandbox-fixture.png"}:
    {id:1,active:true,day:"15",month:lang,type:lang,title:lang,desc:lang,time:"10:00",material_link:"https://example.invalid/sandbox"}]);
  const contentDigest=hash(content),file="data_"+type+".json";
  const q={status:"found",id,kind:"editorial",relationship:"author",draftId,version:2,lifecycleRevision:4,
    reviewerId:reviewer.userId,contentDigest,baseSha,payload:{status:"found",id:draftId,version:2,
      baseSha,contentDigest,content,path:file}};
  const history={status:"found",id:draftId,archived:false,path:file,baseSha,lifecycleRevision:4,versions:[{version:2,contentDigest}]};
  const evidenceHash=hash(["lcm-review-decision-v1",id,"editorial",draftId,2,4,baseSha,contentDigest,reviewer.userId].join("|"));
  const decision={status:"decided",decisionId:randomUUID(),id,reviewerId:reviewer.userId,baseSha,
    decision:"approve",reasonCode:"verified_content",evidenceHash};
  const sim=f.open();t.after(()=>sim.close());
  const preview=()=>sim.preview({id,bearer:"reviewer"});
  return Object.assign(f,{q,history,decision,sim,preview,id});
}
for(const type of ["news","events"]) test("approved "+type+" requires a separate grant",async t=>{
  const f=setup(t,type),plan=await f.preview();
  assert.equal(plan.digest,hash(JSON.stringify({path:plan.path,baseSha:f.head,content:f.q.payload.content})));
  assert.ok(!("content" in plan));
  await f.appoint(f.sim,plan.path);
  const input={id:f.id,digest:plan.digest};
  const run=()=>f.sim.simulate({...input,bearer:"executor"});
  await f.sim.governance.confirmApproval({...input,bearer:"reviewer"});
  await assert.rejects(run(),/FORBIDDEN/);
  f.permission=plan;
  await assert.rejects(f.sim.simulate({...input,bearer:"reviewer"}),/FORBIDDEN/);
  assert.equal((await run()).published,false);
  await assert.rejects(run(),/DUPLICATE_OR_PENDING/);
});
for(const [name,mutate] of Object.entries({
  admission:f=>f.q.kind="admission",pending:f=>f.decision.status="pending",
  rejected:f=>f.decision.decision="reject",returned:f=>f.decision.decision="return",
  reason:f=>f.decision.reasonCode="invalid_content",assignment:f=>f.decision.reviewerId=randomUUID(),
  relationship:f=>f.q.relationship="reviewer",archived:f=>f.history.archived=true,
  revision:f=>f.history.lifecycleRevision++,version:f=>f.history.versions[0].version++,
  head:f=>f.head="a".repeat(40),content:f=>f.q.payload.content+=" ",
  swapped:f=>f.decision.evidenceHash=f.q.contentDigest,path:f=>f.history.path=f.q.payload.path="data_intro.json"
})) test("reject "+name,async t=>{
  const f=setup(t);mutate(f);
  await assert.rejects(f.preview(),/REVIEW_NOT_APPROVED|STALE_EVIDENCE|INVALID_CONTENT/);
  assert.deepEqual(f.sim.pending(),[]);
});
test("stale approval discovered after preview cannot reserve",async t=>{
  const f=setup(t),plan=await f.preview();
  await f.appoint(f.sim,plan.path);
  const input={id:f.id,digest:plan.digest};
  await f.sim.governance.confirmApproval({...input,bearer:"reviewer"});
  f.permission=plan;f.history.archived=true;
  await assert.rejects(f.sim.simulate({...input,bearer:"executor"}),/PROVIDER_UNAVAILABLE/);
  assert.deepEqual(f.sim.history(plan.digest),[]);
});
