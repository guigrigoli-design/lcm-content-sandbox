"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {createRecovery}=require("../tools/content-review/review-recovery/server.cjs");
const {repository}=require("../tools/content-review/simulation-scope.cjs");
const ref={id:randomUUID(),mandate:randomUUID(),attempt:randomUUID()};
const input={...ref,bearer:"test"};
const actor={userId:randomUUID(),sessionId:randomUUID(),aal:"aal2"},head="a".repeat(40);
const server={mode:"local-test",repository,verifySession:async()=>actor,readHead:async()=>head};
const confirmed={state:"confirmed",id:ref.id,attempt:ref.attempt,decisionId:randomUUID(),decision:"approve",
 reasonCode:"verified_content",decidedAt:"2026-12-14T00:00:00Z"};
function mock(value,ok=true){
 const calls=[];
 return {calls,connect:async()=>({release:discard=>calls.push(discard?"discard":"release"),query:async(sql,args)=>{
  calls.push(sql);
  if(sql.includes("as ok from pg_roles"))return {rows:[{ok}]};
  if(sql.includes("recover_receipt")){
   assert.deepEqual(args,[ref.id,ref.mandate,actor.userId,actor.sessionId,head,ref.attempt]);
   return {rows:[{value}]};
  }
 }})};
}
test("03G.6F receipt service checks identity and only reads the expected attempt",async()=>{
 const pool=mock(confirmed),api=createRecovery(server,pool);
 assert.deepEqual(Object.keys(api),["recover"]);
 assert.deepEqual(await api.recover(input),{...confirmed,mayRetry:false});
 assert.equal(pool.calls[0],"begin read only");
 assert.deepEqual(pool.calls.slice(-2),["rollback","release"]);
 assert.equal(pool.calls.some(x=>x.includes("assess")||x==="commit"),false);
});
test("03G.6F receipt service rejects unexpected fields, credentials, or a change of identity",async()=>{
 const pool=mock(confirmed),api=createRecovery(server,pool);
 for(const add of [{userId:actor.userId},{attempt:"bad"},{bearer:""},{binding:head}]){
  await assert.rejects(api.recover({...input,...add}),/RECOVERY_UNAVAILABLE/);
 }
 assert.equal(pool.calls.length,0);
 for(const field of ["readHead","verifySession"]){
  let n=0;
  const cfg={...server,[field]:async()=>++n===1?server[field]():field==="readHead"?"b".repeat(40):{...actor,sessionId:randomUUID()}};
  await assert.rejects(createRecovery(cfg,mock(confirmed)).recover(input),/RECOVERY_UNAVAILABLE/);
 }
 await assert.rejects(createRecovery(server,mock(confirmed,false)).recover(input),/RECOVERY_UNAVAILABLE/);
});
test("03G.6F receipt response rejects payload disclosure, mismatch or impossible decision",async()=>{
 for(const addition of [{content:"private"},{attempt:randomUUID()},{id:randomUUID()},{decision:"publish"},
   {reasonCode:"invalid_content"},{decidedAt:null},{state:"unmatched"}]){
  await assert.rejects(createRecovery(server,mock({...confirmed,...addition})).recover(input),/RECOVERY_UNAVAILABLE/);
 }
});
test("03G.6F absence and conflicts never imply permission to repeat",async()=>{
 for(const state of ["not_visible","unmatched"]){
  assert.deepEqual(await createRecovery(server,mock({state})).recover(input),{state,mayRetry:false});
 }
});
const panel=async options=>(await import("../tools/content-review/review-recovery/panel.mjs")).createDecisionFlow(options);
const intent={binding:"a".repeat(64),decision:"approve",reasonCode:"verified_content"};
test("03G.6F restart from minimal checkpoint checks the same attempt without another write",async()=>{
 let saved,writes=0;
 const config={id:ref.id,mandate:ref.mandate,save:async x=>{saved=x;return true;},
  write:async()=>{writes++;throw Error("connection lost");},
  read:async x=>({...confirmed,attempt:x.attempt,mayRetry:false})};
 const first=await panel(config);
 const pending=first.submit(intent);
 await assert.rejects(first.submit(intent),/INVALID_REVIEW_STATE/);
 assert.equal((await pending).state,"unconfirmed");
 assert.deepEqual(Object.keys(saved).sort(),["attempt","id","mandate"]);
 const after=await panel({...config,previous:saved});
 await assert.rejects(after.submit(intent),/INVALID_REVIEW_STATE/);
 assert.equal((await after.consult()).receipt.attempt,saved.attempt);
 assert.equal(writes,1);
 assert.equal(after.snapshot().canSubmit,false);
});
test("03G.6F missing checkpoint prevents dispatch",async()=>{
 let sent=false;
 for(const save of [async()=>{throw Error();},async()=>false,async()=>undefined]){
  const api=await panel({...ref,save,write:async()=>{sent=true;},read:async()=>{}});
  assert.equal((await api.submit(intent)).state,"checkpoint_failed");
 }
 assert.equal(sent,false);
});
test("03G.6F client stays read-only on pending, unmatched or unavailable receipt",async()=>{
 const options={...ref,previous:ref,save:async()=>{},write:async()=>{}};
 for(const r of [{state:"not_visible",mayRetry:false},{state:"unmatched",mayRetry:false},{state:"confirmed",mayRetry:true}]){
  const flow=await panel({...options,read:async()=>r});
  const result=await flow.consult();
  assert.equal(result.canSubmit,false);
  assert.equal(result.canCheck,true);
  assert.equal(result.state,r.mayRetry?"unavailable":r.state);
 }
 await assert.rejects(panel({...options,read:async()=>{},previous:{...ref,bearer:"test"}}),/INVALID_REVIEW_STATE/);
});
