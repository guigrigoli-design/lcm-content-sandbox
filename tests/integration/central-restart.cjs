"use strict";
// Simulate a restarted loopback transport and a surviving upstream reviewer session.
const assert=require("node:assert/strict"),fs=require("node:fs");
const {randomBytes,randomUUID}=require("node:crypto");
const {serveCentral}=require("../../tools/admin-center/serve-executor-local.cjs");
const {openStore}=require("../../tools/admin-center/reviewer/checkpoint-store.cjs");
async function restart(){
 const {createReviewCenter}=await import("../../tools/admin-center/reviewer/center.mjs");
 const state=(await import("./reviewer-demo.mjs")).fixture();
 const dir=fs.mkdtempSync(require("node:path").join(require("node:os").tmpdir(),"lcm-restart-"));
 const key=randomBytes(32);
 let service,store;
 async function start(){
  store=openStore(dir,key);
  service=await serveCentral({reviewer:createReviewCenter({...state.config,checkpoints:store})});
 }
 async function stop(){
  if(service)await service.close();
  service=null;store?.close();store=null;
 }
 async function send(body,expected=200,token=service.keys.reviewer){
  const response=await fetch(service.origin+"/console",{method:"POST",redirect:"error",
   headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Origin:service.origin},
   body:JSON.stringify(body)});
  assert.equal(response.status,expected);
  return response.json();
 }
 try{
  await start();
  const old=service.keys.reviewer,{id,mandate}=state.items[0],page="received";
  const {view}=await send({page,action:"open",id,mandate});
  const ref={page,id,mandate,attempt:randomUUID()};
  await send({...ref,action:"save"});
  const write={...ref,action:"write",decision:"return",reasonCode:"missing_evidence",binding:view.binding};
  state.lose=true;
  await send(write,409);
  await stop();await start();
  const home={page:"home",action:"list"};
  await send(home,403,old);
  assert.equal((await send(home)).history,1);
  const {previous}=await send({page:"history",action:"open",id,mandate});
  const {result}=await send({page:"history",action:"read",...previous});
  assert.equal(result.decisionId,state.receipts.get(id).decisionId);
  await send(write,409);
  assert.equal(state.receipts.size,1);
  console.log("CENTRAL_RESTART_OK: old code refused, same receipt, no retry");
 }finally{await stop();key.fill(0);fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=restart;
if(require.main===module)restart().catch(()=>{console.error("CENTRAL_RESTART_FAILED");process.exitCode=1;});
