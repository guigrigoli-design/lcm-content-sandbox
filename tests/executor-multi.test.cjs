"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {pair}=require("./fixtures/executor-proposal.cjs");
const {createExecutorConsole}=require("../tools/admin-center/executor-console-local.cjs");
async function client(config){
  const send=createExecutorConsole(config);
  const list=async()=> (await send({action:"list"})).items;
  const tickets=(await list()).map(m=>m.ticket);
  const inspect=i=>send({action:"inspect",ticket:tickets[i]});
  const run=({ticket,challenge})=>send({action:"simulate",ticket,challenge,confirm:true});
  return {list,inspect,run,tickets};
}
test("switching items consumes the prior confirmation and prevents substitution",async t=>{
  const {config,f}=await pair(t),c=await client(config);
  const a=await c.inspect(0),b=await c.inspect(1);
  await assert.rejects(c.run(a),/CONFIRMATION_REQUIRED/);
  await assert.rejects(c.run(b),/CONFIRMATION_REQUIRED/);
  await assert.rejects(c.run({...await c.inspect(0),ticket:b.ticket}),/CONFIRMATION_REQUIRED/);
  assert.deepEqual(f.sim.pending(),[]);
  assert.deepEqual((await c.list()).map(m=>m.steps),[0,0]);
});
for(const cause of ["revocation","stale","wrong grant"])test(cause+" only blocks the affected item",async t=>{
  const {config,f,plans}=await pair(t),c=await client(config);
  const a=await c.inspect(0);
  if(cause==="revocation")f.permissions.delete(f.id);
  if(cause==="stale")f.history.lifecycleRevision++;
  if(cause==="wrong grant")f.permissions.set(f.id,plans[1]);
  await assert.rejects(c.run(a),/FORBIDDEN|STALE_EVIDENCE/);
  const [blocked,other]=await c.list();
  assert.deepEqual(Object.keys(blocked).sort(),["available","status","ticket"]);
  assert.equal(other.available,true);
  assert.equal((await c.run(await c.inspect(1))).status,"completed");
  assert.deepEqual(f.sim.history(plans[0].digest),[]);
});
test("parallel consoles can complete distinct proposals in one journal",async t=>{
  const {config}=await pair(t),a=await client(config),b=await client(config);
  const results=await Promise.all([a.run(await a.inspect(0)),b.run(await b.inspect(1))]);
  assert.deepEqual(results.map(r=>r.status),["completed","completed"]);
  assert.deepEqual((await b.list()).map(m=>m.steps),[10,10]);
});
test("two connections competing for one proposal create only one history",async t=>{
  const {config,f}=await pair(t),sim=f.open();t.after(()=>sim.close());
  const a=await client(config),b=await client({...config,sim});
  const x=await a.inspect(0),y=await b.inspect(0);
  const results=await Promise.allSettled([a.run(x),b.run(y)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.deepEqual((await a.list()).map(m=>m.steps),[10,0]);
});
test("process exit after tree is reconciled independently without retrying either proposal",async t=>{
  const {config,f,plans:[{digest}]}=await pair(t);
  const {grant}=await f.sim.executorView({id:f.id,bearer:"executor"});
  const child=spawnSync(process.execPath,["-e",`
    const [path,dir,g]=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
    const journal=require(path).openLocalJournal(dir,{});
    if(!journal.reserve(g.digest,g.userId,g))process.exit(1);
    if(!journal.append(g.digest,1,"before_tree")||!journal.append(g.digest,2,"after_tree"))process.exit(2);
    process.exit(33);
  `],{input:JSON.stringify([require.resolve("../tools/content-review/local-simulation-journal.cjs"),f.dir,grant]),timeout:8000});
  assert.equal(child.status,33);
  const sim=f.open();t.after(()=>sim.close());
  const c=await client({...config,sim});
  const a=await c.inspect(0);
  assert.equal(a.status,"interrupted");assert.equal(a.challenge,null);
  assert.deepEqual(sim.pending(),[digest]);
  assert.equal((await c.run(await c.inspect(1))).status,"completed");
  const req={digest,snapshot:sim.inspect(digest).snapshot,reason:"INTERRUPTION_CONFIRMED"};
  await assert.rejects(sim.reconcile({...req,bearer:"executor"}),/FORBIDDEN/);
  await assert.rejects(sim.reconcile({...req,bearer:"reconciler",snapshot:"0".repeat(64)}),/REVIEW_BLOCKED/);
  await sim.reconcile({...req,bearer:"reconciler"});
  assert.deepEqual(sim.pending(),[]);
  const items=await c.list();
  assert.deepEqual(items.map(m=>[m.status,m.steps]),[["reviewed",3],["completed",10]]);
  assert.equal(items[0].reason,req.reason);
  assert.equal((await c.inspect(0)).challenge,null);
  await assert.rejects(sim.simulate({id:f.id,digest,bearer:"executor"}),/DUPLICATE_OR_PENDING/);
});
