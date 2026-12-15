"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {command,project}=require("../tools/content-review/distributed-checkpoint/http-protocol.cjs");
const origin="http://127.0.0.1:18767",id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ref={page:"received",id:id(1),mandate:id(2)},list={page:"received",action:"list"};
const cp={state:"reserved",attempt:id(3),mayRetry:false},now=1800000000000;
const row={id:id(1),mandate:id(2),kind:"news",version:1,title:"Teste",expiresAt:now+1000,checkpoint:"reserved",attempt:id(3),mayRetry:false};
test("03G.6X exact persistent wire shapes; no client identities, replay flag or extra response fields",()=>{
 command({...ref,action:"save",attempt:id(3),binding:"a".repeat(64)});
 command({...ref,action:"write",attempt:id(3),decision:"approve",reasonCode:"verified_content"});
 assert.throws(()=>command({...ref,action:"write",attempt:id(3),decision:"approve",reasonCode:"verified_content",binding:"a".repeat(64)}));
 assert.throws(()=>command({...list,role:"issuer"}));
 assert.throws(()=>command({action:"logout"}));
 assert.deepEqual(project(list,{items:[row],now}),{items:[row],now});
 for(const invalid of [{...row,proof:"SECRET"},{...row,mayRetry:true},{...row,expiresAt:now},{...row,attempt:null}])
  assert.throws(()=>project(list,{items:[invalid],now}));
 assert.throws(()=>project(list,{items:[row,row],now}));
 assert.throws(()=>project({...ref,action:"open"},{checkpoint:cp}));
 assert.deepEqual(project({...ref,action:"open"},{checkpoint:{...cp,state:"claimed"}}),{checkpoint:{...cp,state:"claimed"}});
});
test("03G.6X Fetch read-only boundary reuses persistent contract and rejects state-changing requests",async()=>{
 const {createPersistentFetchBoundary}=await import("../tools/content-review/distributed-checkpoint/fetch-boundary.mjs");
 let calls=0;
 const boundary=createPersistentFetchBoundary({mode:"local-test",origin,dispatch:async({command:c})=>{
  calls++;return c.action==="list"?{items:[row],now}:{checkpoint:cp};
 }});
 const call=(c,headers={})=>boundary(new Request(origin+"/console",{method:"POST",headers:{Host:"127.0.0.1:18767",Origin:origin,Authorization:"Bearer synthetic","Content-Type":"application/json",...headers},body:JSON.stringify(c)}));
 assert.equal((await call(list)).status,200);
 assert.deepEqual(await (await call({...ref,action:"status"})).json(),{checkpoint:cp});
 assert.equal((await call({...ref,action:"write",attempt:id(3),decision:"approve",reasonCode:"verified_content"})).status,403);
 assert.equal((await call({...ref,action:"save",attempt:id(3),binding:"a".repeat(64)})).status,403);
 assert.equal((await call(list,{Origin:"https://other.invalid"})).status,403);
 assert.equal((await call({...list,role:"issuer"})).status,400);assert.equal(calls,2);
 assert.throws(()=>createPersistentFetchBoundary({mode:"production",origin,dispatch:async()=>{}}));
});
