"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const origin="http://127.0.0.1:18766";
const list={action:"list",page:"received"};
const valid={section:"received",profile:"Revisor",title:"Revisão editorial",now:1800000000000,items:[]};
const input=(body,headers={})=>new Request(origin+"/console",{method:"POST",headers:{Host:"127.0.0.1:18766",Origin:origin,Authorization:"Bearer fixture","Content-Type":"application/json",...headers},body,...(body instanceof ReadableStream?{duplex:"half"}:{})});
test("03G.6U shared response contract rejects unexpected fields and oversized results",async()=>{
 const {createWorkerBoundary}=await import("../tools/content-review/institutional-identity/worker-boundary.mjs");
 for(const result of [{...valid,token:"PRIVATE"}, {...valid,items:[{title:"x".repeat(300001)}]},valid]){
  const boundary=createWorkerBoundary({mode:"local-test",origin,dispatch:async()=>result});
  const r=await boundary(input(JSON.stringify(list)));
  assert.equal(r.status,result===valid?200:409);
  assert(!(await r.text()).includes("PRIVATE"));
 }
});
test("03G.6U streamed oversized body is bounded before dispatch",async()=>{
 const {createWorkerBoundary}=await import("../tools/content-review/institutional-identity/worker-boundary.mjs");
 let calls=0;
 const boundary=createWorkerBoundary({mode:"local-test",origin,dispatch:async()=>{calls++;return valid;}});
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(4096));c.enqueue(new Uint8Array(4097));c.close();}});
 assert.equal((await boundary(input(stream))).status,413);assert.equal(calls,0);
});
test("03G.6U no non-local activation and no forwarding mutation to services",async()=>{
 const {createWorkerBoundary}=await import("../tools/content-review/institutional-identity/worker-boundary.mjs");
 let calls=0;const dispatch=async()=>{calls++;return valid;};
 assert.throws(()=>createWorkerBoundary({mode:"production",origin,dispatch}),/WORKER_BOUNDARY_BLOCKED/);
 assert.throws(()=>createWorkerBoundary({mode:"local-test",origin:"https://cienciasmilitares.org",dispatch}),/WORKER_BOUNDARY_BLOCKED/);
 const boundary=createWorkerBoundary({mode:"local-test",origin,dispatch});
 for(const action of ["save","write","open","logout"])assert.equal((await boundary(input(JSON.stringify({action,page:"received"})))).status,403);
 assert.equal(calls,0);
});
