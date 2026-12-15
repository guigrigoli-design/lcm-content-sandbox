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

test("03G.6Z write rehearsal requires a separate factory, local marker and fixed origins",async()=>{
 const {createPersistentFetchBoundary,createPersistentWriteRehearsalBoundary}=await import("../tools/content-review/distributed-checkpoint/fetch-boundary.mjs");
 const origin="http://127.0.0.1:18769",marker="03g6z-local-only";
 const save={...ref,action:"save",attempt:id(3),binding:"a".repeat(64)};
 let calls=0;
 const dispatch=async()=>{calls++;return {saved:true};};
 const options={mode:"local-test",origin,marker,dispatch};
 for(const opts of [{...options,marker:"03g6y-local-only"},{...options,mode:"production"},{...options,origin:"https://cienciasmilitares.org"},{...options,origin:"http://127.0.0.1:18768"}])
  assert.throws(()=>createPersistentWriteRehearsalBoundary(opts),/PERSISTENT_FETCH_BLOCKED/);
 const request=(c,headers={})=>new Request(origin+"/console",{method:"POST",headers:{Host:"127.0.0.1:18769",Origin:origin,Authorization:"Bearer synthetic","Content-Type":"application/json",...headers},body:JSON.stringify(c)});
 const readOnly=createPersistentFetchBoundary({...options,mutations:true,write:true});
 assert.equal((await readOnly(request(save))).status,403);assert.equal(calls,0);
 const boundary=createPersistentWriteRehearsalBoundary(options);
 assert.equal((await boundary(request(save,{Origin:"https://external.invalid"}))).status,403);
 assert.equal((await boundary(request({...save,role:"issuer"}))).status,400);
 assert.equal(calls,0);
 const r=await boundary(request(save));assert.equal(r.status,200);assert.deepEqual(await r.json(),{saved:true});
 assert.equal(calls,1);
});
test("03G.6Z dispatched mutation errors and invalid responses are conservatively unconfirmed",async()=>{
 const {createPersistentWriteRehearsalBoundary}=await import("../tools/content-review/distributed-checkpoint/fetch-boundary.mjs");
 const origin="http://127.0.0.1:18770";
 const save={...ref,action:"save",attempt:id(3),binding:"a".repeat(64)};
 const write={...ref,action:"write",attempt:id(3),decision:"approve",reasonCode:"verified_content"};
 let calls=0;
 for(const dispatch of [async()=>{calls++;throw Error("PRIVATE_DSN");},async()=>{calls++;return {proof:"PRIVATE",saved:true};},async()=>{calls++;return {saved:"x".repeat(300001)};}]){
  const boundary=createPersistentWriteRehearsalBoundary({mode:"local-test",origin,marker:"03g6z-local-only",dispatch});
  for(const c of [save,write,list]){
   const r=await boundary(new Request(origin+"/console",{method:"POST",headers:{Host:"127.0.0.1:18770",Origin:origin,Authorization:"Bearer synthetic","Content-Type":"application/json"},body:JSON.stringify(c)}));
   assert.equal(r.status,409);assert.equal(r.headers.get("cache-control"),"no-store");
   assert.deepEqual(await r.json(),{error:c===list?"BLOCKED":"MUTATION_UNCONFIRMED",mayRetry:false});
  }
 }
 assert.equal(calls,9);
});
