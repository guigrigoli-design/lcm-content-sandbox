"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {cases}=require("./fixtures/reconciliation-cases.cjs");
const {createConsole}=require("../tools/admin-center/reconciliation-console-local.cjs");
const list={action:"list"};
async function client(review){
  const send=createConsole(review);
  const {items}=await send(list);
  const inspect=i=>send({action:"inspect",ticket:items[i].ticket});
  return {send,items,inspect};
}
const record=({ticket,challenge},reason="INTERRUPTION_CONFIRMED")=>({action:"record",ticket,challenge,reason,confirm:true});
test("independent decisions keep exact history across reopen",async t=>{
  const {f,review}=await cases(t),c=await client(review);
  assert.deepEqual(c.items.map(i=>i.status),["interrupted","failed"]);
  for(const [i,reason] of ["INTERRUPTION_CONFIRMED","FAILURE_CONFIRMED"].entries()){
    const m=await c.inspect(i);
    assert.equal(m.lastEffect,"after_tree");
    for(const secret of [...review.assigned,...Object.values(f.actors).map(a=>a.userId)])assert(!JSON.stringify(m).includes(secret));
    const cmd=record(m,reason),result=await c.send(cmd);
    assert.equal(result.reason,reason);assert.deepEqual(result.stages,m.stages);
    await assert.rejects(c.send(cmd));
    assert(!(await c.inspect(i)).challenge);
  }
  const sim=f.open();t.after(()=>sim.close());
  assert.deepEqual(sim.pending(),[]);
  assert.deepEqual((await client({...review,sim})).items.map(i=>i.status),["reviewed","reviewed"]);
});
for(const role of ["executor","author","reviewer","manager"])test(role+" cannot see decisions",async t=>{
  const {review}=await cases(t);
  assert.deepEqual((await client({...review,bearer:role})).items,[]);
});
for(const [name,change] of Object.entries({
  session:f=>{f.actors.reconciler.sessionId=randomUUID();},
  revoked:f=>{f.actors.reconciler.active=false;},
  mfa:f=>{f.actors.reconciler.aal="aal1";},
  self:f=>{f.actors.reconciler.userId=f.actors.executor.userId;},
  history:(f,digest)=>{
    const db=new (require("node:sqlite").DatabaseSync)(require("node:path").join(f.dir,"governed.sqlite"));
    try{db.prepare("UPDATE simulation_events_v1 SET recorded_at='2000-01-01' WHERE digest=? AND seq=1").run(digest);}
    finally{db.close();}
  }
}))test("deny changed "+name,async t=>{
  const {f,review}=await cases(t),c=await client(review);
  const cmd=record(await c.inspect(0));change(f,review.assigned[0]);
  await assert.rejects(c.send(cmd));
  assert.equal(f.sim.pending().length,2);
});
test("reject mismatched reason, free text, cross-ticket and reused challenge",async t=>{
  const {review}=await cases(t),c=await client(review);
  for(const patch of [{reason:"FAILURE_CONFIRMED"},{comment:"test"},{confirm:false},{ticket:c.items[1].ticket}]){
    const cmd=record(await c.inspect(0));
    await assert.rejects(c.send({...cmd,...patch}));
    await assert.rejects(c.send(cmd));
  }
  await c.send({action:"logout"});await assert.rejects(c.send(list));
});
test("competing decisions consume a single snapshot",async t=>{
  const {review}=await cases(t),a=await client(review),b=await client(review);
  const x=record(await a.inspect(0)),y=record(await b.inspect(0));
  const result=await Promise.allSettled([a.send(x),b.send(y)]);
  assert.equal(result.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(review.sim.pending().length,1);
});
