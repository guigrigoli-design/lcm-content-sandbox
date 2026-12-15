"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),http=require("node:http");
const {serveAuthenticatedLocal}=require("../../tools/content-review/institutional-identity/http-local.cjs");
const {demo}=require("./authenticated-http-demo.cjs");
const list={action:"list",page:"received"};
function request(s,{path="/console",method="POST",headers={},body=JSON.stringify(list),rawHeaders}={}){
 const u=new URL(s.origin);
 const base={Host:u.host,Origin:s.origin,Authorization:"Bearer "+(s.key||"test"),"Content-Type":"application/json"};
 const h={...base,...headers};
 for(const k of Object.keys(h))if(h[k]===null)delete h[k];
 return new Promise((resolve,reject)=>{
  const q=http.request({hostname:"127.0.0.1",port:u.port,path,method,headers:rawHeaders||h,agent:false},r=>{
   const chunks=[];r.on("data",c=>chunks.push(c));r.on("end",()=>{const raw=Buffer.concat(chunks).toString();let data;try{data=JSON.parse(raw);}catch{}resolve({status:r.statusCode,headers:r.headers,raw,data});});
  });
  q.on("error",reject);q.setTimeout(4000,()=>q.destroy(Error("test timeout")));
  if(body!==null){if(Array.isArray(body)){for(const c of body)q.write(c);}else q.write(body);}q.end();
 });
}
test("03G.6T loopback HTTP rejects wrong host, origin, methods and credentials without dispatch",async()=>{
 let calls=0;
 const s=await serveAuthenticatedLocal({mode:"local-test",transport:{dispatch:async()=>{calls++;throw Error("private");}}});
 try{
  for(const opts of [{headers:{Host:"example.test"}},{headers:{Origin:"http://other.test"}},{headers:{Origin:null}},
   {headers:{Cookie:"x=y"}},{headers:{"X-Forwarded-For":"127.0.0.1"}},{headers:{Authorization:null}},
   {headers:{Authorization:"Basic abc"}},{headers:{"Sec-Fetch-Site":"cross-site"}}]){
   assert.equal((await request(s,opts)).status,403);
  }
  assert.equal((await request(s,{method:"OPTIONS",body:null})).status,405);
  assert.equal((await request(s,{path:"/console?token=secret"})).status,404);
  assert.equal((await request(s,{path:"/unknown",method:"GET",body:null})).status,404);
  const dup=["Host",new URL(s.origin).host,"Origin",s.origin,"Authorization","Bearer a","Authorization","Bearer b","Content-Type","application/json","Content-Length",String(Buffer.byteLength(JSON.stringify(list)))];
  assert.equal((await request(s,{rawHeaders:dup})).status,403);
  assert.equal(calls,0);
 }finally{await s.close();}
});
test("03G.6T rejects malformed, non-UTF8, compressed and oversize bodies before routing",async()=>{
 let calls=0;const s=await serveAuthenticatedLocal({mode:"local-test",transport:{dispatch:async()=>{calls++;throw Error("private");}}});
 try{
  for(const body of ["{","[]","null",'{"action":"list","role":"issuer"}','{"action":"list","page":{"x":1}}',Buffer.from([0xff])])
   assert.equal((await request(s,{body})).status,400);
  assert.equal((await request(s,{headers:{"Content-Type":"text/plain"}})).status,415);
  assert.equal((await request(s,{headers:{"Content-Encoding":"gzip"}})).status,415);
  assert.equal((await request(s,{body:"x".repeat(9000),headers:{"Content-Length":"9000"}})).status,413);
  assert.equal((await request(s,{body:["x".repeat(4096),"x".repeat(4097)]})).status,413);
  assert.equal(calls,0);
 }finally{await s.close();}
});
test("03G.6T successful response and errors are bounded, never expose internal fields",async()=>{
 const s=await serveAuthenticatedLocal({mode:"local-test",transport:{dispatch:async({command})=>{
  if(command.action==="write")return {result:{secret:"DO_NOT_LEAK"}};
  if(command.page==="history")throw Error("DO_NOT_LEAK");
  if(command.page==="mine")return {items:[],token:"DO_NOT_LEAK"};
  return {items:[],now:Date.now(),profile:"Revisor",section:"received",title:"Revisão editorial"};
 }}});
 try{
  const ok=await request(s);assert.equal(ok.status,200);assert.deepEqual(ok.data.items,[]);
  for(const [k,v] of Object.entries({"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","cross-origin-resource-policy":"same-origin","x-frame-options":"DENY"}))assert.equal(ok.headers[k],v);
  assert.equal(ok.headers["access-control-allow-origin"],undefined);
  assert.equal(ok.headers["set-cookie"],undefined);
  for(const command of [{action:"list",page:"mine"},{action:"list",page:"history"},{action:"write",page:"received"}]){
   const r=await request(s,{body:JSON.stringify(command)});
   assert.equal(r.status,409);assert(!r.raw.includes("DO_NOT_LEAK"));assert.equal(r.data.mayRetry,false);
   assert.equal(r.data.error,command.action==="write"?"WRITE_UNCONFIRMED":"BLOCKED");
  }
 }finally{await s.close();}
});
test("03G.6T in-flight limit rejects excess requests and hosted mode is disabled",async()=>{
 await assert.rejects(serveAuthenticatedLocal({mode:"production",transport:{dispatch:async()=>{}}}),/HTTP_BOUNDARY_BLOCKED/);
 let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const s=await serveAuthenticatedLocal({mode:"local-test",maxInflight:1,transport:{dispatch:async()=>{entered();await gate;return {items:[],now:Date.now(),profile:"Revisor",section:"received",title:"Revisão editorial"};}}});
 let pending;
 try{pending=request(s);await started;assert.equal((await request(s)).status,429);release();assert.equal((await pending).status,200);}
 finally{release();if(pending)await pending.catch(()=>{});await s.close();}
});
test("03G.6T real HTTP transport preserves single decision and authorized receipt after lost acknowledgement",async()=>{
 const s=await demo();
 const send=command=>request(s,{body:JSON.stringify(command)});
 try{
  const invalid=await request(s,{headers:{Authorization:"Bearer wrong"}});assert.equal(invalid.status,409);
  const q=await send(list);assert.equal(q.status,200);const row=q.data.items[0],ref={page:"received",id:row.id,mandate:row.mandate};
  const v=await send({...ref,action:"open"});assert.equal(v.status,200);
  const attempt=require("node:crypto").randomUUID();
  assert.equal((await send({...ref,action:"save",attempt})).status,200);
  s.state.lose=true;
  const cmd={...ref,action:"write",attempt,binding:v.data.view.binding,decision:"approve",reasonCode:"verified_content"};
  const lost=await send(cmd);assert.equal(lost.status,409);assert.equal(lost.data.error,"WRITE_UNCONFIRMED");
  assert.equal((await send(cmd)).status,409);assert.equal(s.state.receipts.size,1);
  assert.equal(s.state.actions.filter(a=>a==="write").length,1);
  const r=await send({...ref,action:"read",attempt});assert.equal(r.status,200);assert.equal(r.data.result.state,"confirmed");
  assert.equal((await send({action:"logout"})).status,200);assert.equal((await send(list)).status,409);
 }finally{await s.close();}
});
