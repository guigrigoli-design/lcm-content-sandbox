"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createAdminHandler,ROUTES}=require("../tools/content-review/admin-http.cjs");
const origin="https://sandbox.example.invalid",token="abc.def.ghi";
function setup(opts={}){const calls=[];const handle=createAdminHandler({origin,service:{invoke:async(op,input)=>{calls.push({op,input});return {kind:"synthetic",writeEnabled:false};}},...opts});return {handle,calls};}
function req(path="/api/admin/snapshot",body={},opts={}){const {headers={},method="POST",...rest}=opts;return new Request(origin+path,{method,headers:{origin,authorization:"Bearer "+token,"content-type":"application/json",...headers},...(method==="POST"?{body:typeof body==="string"?body:JSON.stringify(body)}:{}),...rest});}
test("all declared read and decision routes bind bearer exclusively from header",async()=>{const {handle,calls}=setup();for(const [path,[op,keys]] of Object.entries(ROUTES)){if(op.startsWith("submit"))continue;const body=Object.fromEntries(keys.map(k=>[k,"synthetic"]));const r=await handle(req(path,body));assert.equal(r.status,200);assert.deepEqual(calls.at(-1),{op,input:{bearer:token,...body}});assert.match(r.headers.get("cache-control"),/no-store/);assert.equal(r.headers.get("access-control-allow-origin"),null);}});
test("default denies both submission routes before service invocation",async()=>{const {handle,calls}=setup();for(const path of ["/api/admin/submit","/api/admin/admission/submit"])assert.equal((await handle(req(path))).status,403);assert.equal(calls.length,0);});
test("reject unknown routes, query strings, methods and foreign origin",async()=>{const {handle,calls}=setup();for(const [request,status] of [[req("/api/admin/merge"),404],[req("/api/admin/snapshot?x=1"),404],[req(undefined,{}, {method:"GET"}),405],[req(undefined,{}, {headers:{origin:"https://other.invalid"}}),403],[req(undefined,{}, {headers:{"sec-fetch-site":"cross-site"}}),403]])assert.equal((await handle(request)).status,status);assert.equal(calls.length,0);});
test("reject cookie credentials, malformed bearer, media type and extra fields",async()=>{const {handle,calls}=setup();for(const [request,status] of [[req(undefined,{}, {headers:{cookie:"session=x"}}),400],[req(undefined,{}, {headers:{authorization:"Bearer invalid"}}),401],[req(undefined,{}, {headers:{"content-type":"text/plain"}}),415],[req(undefined,{bearer:"spoof"}),400],[req(undefined,"{"),400]])assert.equal((await handle(request)).status,status);assert.equal(calls.length,0);});
test("streaming size limit and invalid UTF8 fail closed",async()=>{const {handle,calls}=setup();assert.equal((await handle(req(undefined,"x".repeat(300*1024+1)))).status,413);assert.equal((await handle(new Request(origin+"/api/admin/snapshot",{method:"POST",headers:{origin,authorization:"Bearer "+token,"content-type":"application/json"},body:Uint8Array.of(255)}))).status,400);assert.equal(calls.length,0);});
test("errors sanitized and no-store even on failure",async()=>{for(const [message,status,expected] of [["STALE_BASE",409,"STALE_BASE"],["private password",503,"SERVICE_UNCONFIRMED"]]){const {handle}=setup({service:{invoke:async()=>{throw Error(message);}}});const r=await handle(req());assert.equal(r.status,status);assert.deepEqual(await r.json(),{ok:false,error:expected});assert.match(r.headers.get("cache-control"),/no-store/);}});
test("explicit server activation permits submission dispatch only, not merge",async()=>{const {handle,calls}=setup({enableDraftWrites:true});assert.equal((await handle(req("/api/admin/submit",{raw:"{}",approvedDigest:"a",confirmedManifestDigest:"b"}))).status,200);assert.equal(calls[0].op,"submit");assert.equal((await handle(req("/api/admin/merge"))).status,404);});

test("reject invalid trusted resource limits",()=>{
 for(const opts of [{bodyTimeoutMs:0},{bodyTimeoutMs:60001},{maxConcurrent:0},{maxConcurrent:129},{maxConcurrent:1.5}])assert.throws(()=>setup(opts),/Invalid endpoint resource limits/);
});
test("stalled body is cancelled and its capacity released",async()=>{
 const {handle,calls}=setup({bodyTimeoutMs:20,maxConcurrent:1});let cancelled=false;
 const body=new ReadableStream({cancel(){cancelled=true;}});
 const r=await handle(new Request(origin+"/api/admin/snapshot",{method:"POST",headers:{origin,authorization:"Bearer "+token,"content-type":"application/json"},body,duplex:"half"}));
 assert.equal(r.status,408);assert.deepEqual(await r.json(),{ok:false,error:"BODY_TIMEOUT"});assert.equal(cancelled,true);assert.equal(calls.length,0);
 assert.equal((await handle(req())).status,200);
});
test("capacity stays reserved until service settles, then releases even on rejection",async()=>{
 let entered,release;const ready=new Promise(r=>entered=r),pending=new Promise((_,reject)=>release=reject);let count=0;
 const {handle}=setup({maxConcurrent:1,service:{invoke:async()=>{if(++count===1){entered();return pending;}return {kind:"synthetic"};}}});
 const first=handle(req());await ready;
 const blocked=await handle(req());assert.equal(blocked.status,503);assert.equal(blocked.headers.get("retry-after"),"1");assert.equal(count,1);
 release(Error("internal"));assert.equal((await first).status,503);
 assert.equal((await handle(req())).status,200);
});
