"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {panel}=require("./fixtures/governance-panel.cjs");
const {createConsole}=require("../tools/admin-center/governance-console-local.cjs");
const list={action:"list"},confirm=m=>({action:"confirm",challenge:m.challenge,agree:true});
async function client(config){
  const send=createConsole(config),{items,people}=await send(list);
  const req={action:"appoint",person:people[0].ticket,path:"data_events.json",role:"approve",starts:null,ends:Date.now()+600000};
  return {send,items,people,req};
}
test("manager can schedule all three functions without exposing identities",async t=>{
  const {config,f}=await panel(t),{send,people,req}=await client(config);
  for(const [i,role] of ["approve","simulate","reconcile"].entries()){
    const m=await send({...req,role,person:people[i].ticket,starts:Date.now()+120000});
    const result=await send(confirm(m));
    assert.equal(result.items[0].status,"scheduled");
    for(const a of Object.values(f.actors)){
      assert(!JSON.stringify(result).includes(a.userId));assert(!JSON.stringify(result).includes(a.sessionId));
    }
    await assert.rejects(send(confirm(m)));
  }
  assert.equal((await send(list)).items.length,6);
});
test("prevent overlapping roles per category and allow contiguous terms",async t=>{
  const {config}=await panel(t),{send,req}=await client(config);
  assert.deepEqual(await send({...req,path:"data_news.json",role:"simulate"}),{conflict:true});
  await send(confirm(await send(req)));
  assert.deepEqual(await send({...req,role:"reconcile",starts:req.ends-1,ends:req.ends+1000}),{conflict:true});
  const result=await send(confirm(await send({...req,starts:req.ends,ends:req.ends+60000})));
  assert.equal(result.items[0].status,"scheduled");
});
test("revocation removes executor access while preserving the original record",async t=>{
  const {config,f}=await panel(t),{send,items}=await client(config);
  const view=()=>f.sim.executorView({id:f.id,bearer:"executor"});
  await view();
  const {ticket}=items.find(m=>m.role==="simulate");
  const result=await send(confirm(await send({action:"revoke",ticket})));
  assert.equal(result.items.find(m=>m.role==="simulate").status,"revoked");
  assert.equal(result.items.length,3);
  await assert.rejects(view(),/FORBIDDEN/);
  await assert.rejects(send({action:"revoke",ticket}));
});
test("other profiles cannot audit or appoint themselves",async t=>{
  const {config}=await panel(t);
  for(const bearer of ["executor","reviewer","author","reconciler"])
    await assert.rejects(client({...config,bearer}));
  assert.throws(()=>createConsole({...config,people:[{userId:config.manager.userId,label:"Gestor"}]}));
});
test("reject stale confirmation after a different manager action",async t=>{
  const {config}=await panel(t),a=await client(config),b=await client(config);
  const m=await a.send(a.req);
  await b.send(confirm(await b.send({...b.req,person:b.people[1].ticket,role:"simulate"})));
  await assert.rejects(a.send(confirm(m)));
});
test("competing transactions cannot grant conflicting roles",async t=>{
  const {config,f}=await panel(t),sim=f.open();t.after(()=>sim.close());
  const a=await client(config),b=await client({...config,api:sim.governance});
  const x=await a.send(a.req),y=await b.send({...b.req,role:"simulate"});
  const result=await Promise.allSettled([a.send(confirm(x)),b.send(confirm(y))]);
  assert.equal(result.filter(r=>r.status==="fulfilled").length,1);
  assert.equal((await a.send(list)).items.length,4);
});
for(const [name,patch] of Object.entries({path:{path:"other"},role:{role:"manager"},person:{person:"other"},
  expired:{ends:1},past:{starts:1},empty:{starts:123,ends:123},extra:{note:"free"}}))
  test("invalid request "+name,async t=>{
    const {config}=await panel(t),{send,req}=await client(config);
    await assert.rejects(send({...req,...patch}));assert.equal((await send(list)).items.length,3);
  });
test("logout or refresh discards pending operation",async t=>{
  const {config}=await panel(t),{send,req}=await client(config);
  const m=await send(req);await send(list);await assert.rejects(send(confirm(m)));
  await send({action:"logout"});await assert.rejects(send(list));
});
test("changed manager session and downgraded authentication block confirmation",async t=>{
  const {config}=await panel(t),{send,req}=await client(config);
  const m=await send(req);
  config.manager.sessionId=require("node:crypto").randomUUID();
  await assert.rejects(send(confirm(m)));
  config.manager.aal="aal1";await assert.rejects(client(config));
});
test("reviewer revocation invalidates execution even when executor remains active",async t=>{
  const {config,f}=await panel(t),{send,items}=await client(config);
  const {ticket}=items.find(m=>m.role==="approve");
  const m=await send(confirm(await send({action:"revoke",ticket})));
  assert.equal(m.items.find(r=>r.role==="simulate").status,"active");
  await assert.rejects(f.sim.executorView({id:f.id,bearer:"executor"}),/FORBIDDEN/);
});
test("reconciliation loses only the revoked category",async t=>{
  const {f,review}=await require("./fixtures/reconciliation-cases.cjs").cases(t);
  const {manager,reconciler}=f.actors;
  const {send,items}=await client({mode:"local-test",api:f.sim.governance,bearer:"manager",manager,
    people:[{userId:reconciler.userId,label:"Perfil de teste"}]});
  const {ticket}=items.find(m=>m.role==="reconcile"&&m.path==="data_news.json");
  const view=i=>f.sim.reviewView({digest:review.assigned[i],bearer:"reconciler"});
  const before=await view(0);
  await send(confirm(await send({action:"revoke",ticket})));
  await assert.rejects(view(0),/REVIEW_BLOCKED/);
  await assert.rejects(f.sim.reconcile({bearer:"reconciler",digest:review.assigned[0],
    snapshot:before.snapshot,reason:"INTERRUPTION_CONFIRMED"},before.binding),/REVIEW_BLOCKED/);
  assert.equal((await view(1)).status,"failed");
});
