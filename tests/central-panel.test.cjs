"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {central}=require("./fixtures/central-panel.cjs");
const list=page=>({action:"list",page});
const pages={author:"mine",reviewer:"review",executor:"execution",reconciler:"reconciliation",manager:"management"};
async function inspect(send,page){
  const {items:[{ticket}]}=await send(list(page));
  const {challenge}=await send({page,ticket,action:"inspect"});
  return {page,ticket,challenge,confirm:true};
}
async function submit(p){
  return p.author({...await inspect(p.author,"mine"),action:"submit"});
}
async function decide(p,reason="verified_content"){
  return p.reviewer({...await inspect(p.reviewer,"review"),action:"decide",reason});
}
for(const [role,page] of Object.entries(pages))test("central limits pages and actions for "+role,async t=>{
  const {profiles,f}=await central(t),send=profiles[role];
  const home=await send(list("home"));assert.equal(home.section,page);
  for(const other of Object.values(pages))if(page!==other)await assert.rejects(send(list(other)));
  for(const area of ["home","history"])await assert.rejects(send({page:area,action:"confirm"}));
  const history=await send(list("history"));
  for(const item of history.items)assert(!Object.hasOwn(item,"ticket"));
  for(const a of Object.values(f.actors))assert(!JSON.stringify(history).includes(a.userId));
  await assert.rejects(send({...list(page),role:"manager"}));
  await send({action:"logout"});await assert.rejects(send(list(page)));
});
test("synthetic submission, decision, simulation, independent reconciliation and history",async t=>{
  const {profiles:p}=await central(t);
  assert.equal((await p.executor(list("home"))).work,0);
  await submit(p);await decide(p);
  assert.equal((await p.author(list("history"))).items[0].status,"approved");
  const cmd={...await inspect(p.executor,"execution"),action:"simulate"};
  assert.equal((await p.executor(cmd)).status,"completed");await assert.rejects(p.executor(cmd));
  const review=await inspect(p.reconciler,"reconciliation");
  await p.reconciler({...review,action:"record",reason:"INTERRUPTION_CONFIRMED"});
  assert.deepEqual((await p.executor(list("history"))).items.map(m=>m.status),["completed","reviewed"]);
});
test("returned proposal stays out of execution",async t=>{
  const {profiles:p}=await central(t);await submit(p);await decide(p,"changes_required");
  assert.equal((await p.author(list("history"))).items[0].status,"returned");
  assert.equal((await p.executor(list("home"))).work,0);
});
test("grant remains separate from approval",async t=>{
  const {profiles:p,f}=await central(t);f.permissions.delete(f.id);
  await submit(p);await decide(p);
  assert.equal((await p.executor(list("home"))).work,0);
});
test("governance revocation removes a pending review before decision",async t=>{
  const {profiles:p}=await central(t);await submit(p);
  const cmd=await inspect(p.reviewer,"review"),page="management";
  const {ticket}=(await p.manager(list(page))).items.find(m=>m.role==="approve"&&m.path==="data_news.json");
  const {challenge}=await p.manager({page,action:"revoke",ticket});
  await p.manager({page,action:"confirm",challenge,agree:true});
  await assert.rejects(p.reviewer({...cmd,action:"decide",reason:"verified_content"}));
  assert.equal((await p.reviewer(list("home"))).work,0);
  assert.equal((await p.executor(list("home"))).work,0);
});
test("cannot reuse a preview after navigation or a change in content",async t=>{
  const {profiles:p,f}=await central(t);
  const cmd={...await inspect(p.author,"mine"),action:"submit"};
  await p.author(list("home"));await assert.rejects(p.author(cmd));
  const again={...await inspect(p.author,"mine"),action:"submit"};
  f.q.payload.content="[]";await assert.rejects(p.author(again));
});
test("lost MFA or replaced session denies overview",async t=>{
  const {profiles:p,f}=await central(t);f.actors.manager.aal="aal1";
  f.actors.author.sessionId=require("node:crypto").randomUUID();
  await assert.rejects(p.manager(list("home")));await assert.rejects(p.author(list("home")));
});
