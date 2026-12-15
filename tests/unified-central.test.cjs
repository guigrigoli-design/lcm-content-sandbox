"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createIssuerCentral}=require("../tools/admin-center/supervision/central.cjs");
const {fixture}=require("./integration/supervision-demo-local.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const home={page:"home",action:"list"},inventory={page:"supervision",action:"list"};
function start(){const f=fixture();return {...f,send:createIssuerCentral({mode:"local-test",dispatch:f.dispatch})};}
test("03G.6O issuer central keeps history and cursor inside active inventory",async()=>{
 const {send}=start();
 const h=await send(home);assert.equal(h.profile,"Emissor");assert.equal(h.section,"supervision");
 assert.equal(h.supervision.items.length,10);
 await assert.rejects(send({page:"supervision",action:"list",after:h.supervision.next}),/ISSUER_CENTRAL_BLOCKED/);
 await assert.rejects(send({page:"supervision",action:"history",id:id(1)}),/ISSUER_CENTRAL_BLOCKED/);
 const p=await send(inventory);
 assert.deepEqual((await send({page:"supervision",action:"history",id:id(1)})).history.items,[]);
 const next=await send({...inventory,after:p.supervision.next});
 assert.equal(next.supervision.items.length,2);
 await assert.rejects(send({page:"supervision",action:"history",id:id(1)}),/SUPERVISION_BLOCKED/);
});
test("03G.6O issuer central denies arbitrary commands, role fields and other pages",async()=>{
 const {send}=start();
 for(const command of [{page:"management",action:"list"},{page:"execution",action:"simulate"},
  {page:"supervision",action:"renew",id:id(1)},{...home,role:"manager"},
  {page:"history",action:"list"},{...inventory,limit:50}]){
  await assert.rejects(send(command),/ISSUER_CENTRAL_BLOCKED/);
 }
 await send(inventory);
});
test("03G.6O issuer session revalidation and terminal logout",async()=>{
 const {send,state}=start();await send(inventory);
 state.aal="aal1";await assert.rejects(send({page:"supervision",action:"history",id:id(1)}),/SUPERVISION_BLOCKED/);
 state.aal="aal2";await send(inventory);
 state.sessionId=id(99);await assert.rejects(send(home),/SUPERVISION_BLOCKED/);
 await send({action:"logout"});await assert.rejects(send(home),/ISSUER_CENTRAL_BLOCKED/);
});
