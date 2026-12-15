"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createAuthenticatedTransport}=require("../tools/content-review/institutional-identity/transport.cjs");
const {createIdentityContract}=require("../tools/content-review/institutional-identity/contract.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const stamp=1800000000000,head="a".repeat(40);
const list={page:"received",action:"list"},ref={page:"received",id:id(10),mandate:id(11)};
const save={...ref,action:"save",attempt:id(12)},write={...ref,action:"write",attempt:id(12),binding:"b".repeat(64),decision:"approve",reasonCode:"verified_content"};
function fixture(){
 const state={role:"researcher",active:true,head,grant:true,grantId:id(7),session:id(2),user:id(1),expires:stamp+60000,failWrite:false,calls:[],authorReads:0,scope:true,instances:0,wrongEcho:false};
 const identity=createIdentityContract({mode:"local-test",now:()=>stamp,policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
  verifyToken:async b=>{if(!["token","refresh"].includes(b))throw Error("private token details");return {userId:state.user,sessionId:state.session,aal:"aal2",expiresAt:stamp+60000};},
  readCurrent:async x=>({...x,role:state.role,domainId:1,active:state.active,aal:"aal2",createdAt:stamp-100000,refreshedAt:stamp-1000,
   cutoff:null,notAfter:null,sessionCount:1,deleted:false,anonymous:false,bannedUntil:null})});
 const cfg={mode:"local-test",identity,now:()=>stamp,readHead:async()=>state.head,
  authorize:async x=>({...x,id:state.grantId,active:state.grant&&
   (x.proposal===null||state.scope&&x.proposal===ref.id&&x.mandate===ref.mandate),grantedAt:stamp-1000,expiresAt:state.expires,
   ...(state.wrongEcho?{action:"other"}:{})}),
  readAuthor:async()=>{state.authorReads++;return {items:[]};},
  createReviewer:async({authorize})=>{
   state.instances++;
   return async cmd=>{
    if(cmd.action==="logout")return {closed:true};
    const a=await authorize();assert.equal(a.role,"reviewer");state.calls.push(cmd.action);
    if(cmd.action==="write"&&state.failWrite)throw Error("connection lost");
    return {ok:true};
   };
  }};
 const transport=createAuthenticatedTransport(cfg),send=(command,bearer="token")=>transport.dispatch({bearer,command});
 return {state,cfg,transport,send};
}
test("03G.6S author is routed by server identity and remains read-only",async()=>{
 const f=fixture();f.state.role="administrator";
 assert.deepEqual(await f.send({action:"list",page:"mine"}),{items:[]});
 assert.equal(f.state.authorReads,1);assert.deepEqual(f.state.calls,[]);
 await assert.rejects(f.send(list),/TRANSPORT_BLOCKED/);
});
test("03G.6S no client-selected role, bearer, identity, scope or privileged page",async()=>{
 for(const command of [{...list,role:"issuer"},{...list,bearer:"fake"},{...list,userId:id(9)},{action:"list",page:"management"},
  {action:"list",page:"supervision"},{...write,page:"history"},{...write,id:id(99)},{...write,reasonCode:"other"}]){
  const f=fixture();await assert.rejects(f.send(command),/TRANSPORT_BLOCKED/);assert.deepEqual(f.state.calls,[]);
 }
});
test("03G.6S grant required and revoked, replaced or stale authorization is blocked",async()=>{
 for(const [field,value] of [["grant",false],["grantId",id(8)],["head","c".repeat(40)],["expires",stamp],["active",false],["role","coordinator"],["wrongEcho",true]]){
  const f=fixture();await f.send(list);f.state[field]=value;
  await assert.rejects(f.send(list),/TRANSPORT_BLOCKED/);assert.deepEqual(f.state.calls,["list"]);
 }
});
test("03G.6S exact scope and refresh retain one handler; logout is terminal",async()=>{
 const f=fixture();await f.send(list);await f.send({...ref,action:"open"},"refresh");await f.send(save);
 assert.equal(f.state.instances,1);assert.deepEqual(f.state.calls,["list","open","save"]);
 await f.send({action:"logout"});await assert.rejects(f.send(list,"refresh"),/TRANSPORT_BLOCKED/);
});
test("03G.6S ambiguous write never resends and preserves same-session read",async()=>{
 const f=fixture();await f.send({...ref,action:"open"});await f.send(save);f.state.failWrite=true;
 await assert.rejects(f.send(write),/TRANSPORT_WRITE_UNCONFIRMED/);
 await assert.rejects(f.send(write),/TRANSPORT_BLOCKED/);
 await assert.rejects(f.send({...save,attempt:id(13)}),/TRANSPORT_BLOCKED/);
 assert.deepEqual(await f.send({...ref,page:"checking",action:"read",attempt:id(12)}),{ok:true});
 assert.equal(f.state.instances,1);assert.deepEqual(f.state.calls,["open","save","write","read"]);
});
test("03G.6S acknowledged attempt cannot be sent twice",async()=>{
 const f=fixture();await f.send(write);
 await assert.rejects(f.send(write),/TRANSPORT_BLOCKED/);
 assert.deepEqual(f.state.calls,["write"]);
});
test("03G.6S invalid credential, hosted mode and concurrent same-session operation fail closed",async()=>{
 const f=fixture();assert.throws(()=>createAuthenticatedTransport({...f.cfg,mode:"production"}),/TRANSPORT_BLOCKED/);
 await assert.rejects(f.send(list,"bad"),/^Error: TRANSPORT_BLOCKED$/);
 const outcomes=await Promise.allSettled([f.send(list),f.send(list)]);
 assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);assert.deepEqual(f.state.calls,["list"]);
});
