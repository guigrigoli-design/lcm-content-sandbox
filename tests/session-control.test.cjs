"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createSessionControl}=require("../tools/content-review/institutional-identity/session-control.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),stamp=1800000000000;
function fixture(){
 const token={userId:id(1),sessionId:id(2),aal:"aal2",expiresAt:stamp+60000};
 const actor={userId:token.userId,sessionId:token.sessionId,role:"researcher",domainId:1,aal:"aal2",createdAt:stamp-10000,cutoff:null,authorization:"not_evaluated"};
 const state={row:{userId:token.userId,sessionId:token.sessionId,createdAt:actor.createdAt,state:"active"},calls:0,now:stamp,lose:false};
 const opts={mode:"local-test",now:()=>state.now,verifyToken:async b=>{if(b!=="valid")throw Error("PRIVATE");return {...token};},
  identity:{resolve:async()=>{if(state.row?.state!=="active")throw Error("ended");return {...actor};}},
  readTermination:async s=>{assert.deepEqual(s,{userId:token.userId,sessionId:token.sessionId});return state.row;},
  terminateSelf:async(s,b)=>{assert.equal(b,"valid");assert.deepEqual(s,{userId:token.userId,sessionId:token.sessionId,createdAt:actor.createdAt});state.calls++;state.row.state="ended";if(state.lose)throw Error("PRIVATE");return {terminated:true};}};
 const send=(action,extra={},b="valid",config=opts)=>createSessionControl(config).dispatch({bearer:b,command:{action,...extra}});
 return {token,actor,state,opts,send};
}
const blocked=p=>assert.rejects(p,/^Error: SESSION_BLOCKED$/);
const unconfirmed=p=>assert.rejects(p,/^Error: SESSION_TERMINATION_UNCONFIRMED$/);
test("03G.7D self-only logout with independent status and no second termination",async()=>{
 const f=fixture();assert.deepEqual(await f.send("session-status"),{state:"not_confirmed",mayRetry:false});
 assert.deepEqual(await f.send("logout"),{state:"ended",mayRetry:false});
 assert.deepEqual(await f.send("session-status"),{state:"ended",mayRetry:false});
 await blocked(f.send("logout"));assert.equal(f.state.calls,1);
});
test("03G.7D lost acknowledgement is not retried and later status confirms termination",async()=>{
 const f=fixture();f.state.lose=true;await unconfirmed(f.send("logout"));
 assert.deepEqual(await f.send("session-status"),{state:"ended",mayRetry:false});
 await blocked(f.send("logout"));assert.equal(f.state.calls,1);
});
test("03G.7D rejects cross-session target, global logout, invalid and expired bearer",async()=>{
 const f=fixture();
 for(const extra of [{sessionId:id(8)},{userId:id(9)},{scope:"global"},{scope:"others"}])await blocked(f.send("logout",extra));
 await blocked(f.send("logout",{},"wrong"));await blocked(f.send("session-status",{},"wrong"));
 f.state.now=f.token.expiresAt;await blocked(f.send("logout"));await blocked(f.send("session-status"));assert.equal(f.state.calls,0);
});
test("03G.7D absent row is not proof; malformed or foreign observation fails closed",async()=>{
 const f=fixture(),row=f.state.row;f.state.row=null;
 assert.deepEqual(await f.send("session-status"),{state:"not_confirmed",mayRetry:false});
 await blocked(f.send("logout"));
 for(const x of [{...row,userId:id(9)},{...row,sessionId:id(8)},{...row,state:"revoked"},{...row,extra:true}]){
  f.state.row=x;await blocked(f.send("session-status"));await blocked(f.send("logout"));
 }
 assert.equal(f.state.calls,0);
});
test("03G.7D changes before dispatch block and ambiguous provider responses stay unconfirmed",async()=>{
 const f=fixture();let reads=0;
 await blocked(f.send("logout",{},"valid",{...f.opts,identity:{resolve:async()=>({...f.actor,domainId:++reads})}}));
 assert.equal(f.state.calls,0);
 for(const terminateSelf of [async()=>({terminated:false}),async()=>({terminated:true}),async()=>{throw Error("PRIVATE");}]){
  await unconfirmed(f.send("logout",{},"valid",{...f.opts,terminateSelf}));
  assert.deepEqual(await f.send("session-status"),{state:"not_confirmed",mayRetry:false});
 }
});
test("03G.7D refuses hosted mode, non-AAL2 and mismatched identity",async()=>{
 const f=fixture();assert.throws(()=>createSessionControl({...f.opts,mode:"production"}),/SESSION_BLOCKED/);
 f.token.aal="aal1";await blocked(f.send("logout"));f.token.aal="aal2";f.actor.sessionId=id(9);
 await blocked(f.send("logout"));assert.equal(f.state.calls,0);
});
