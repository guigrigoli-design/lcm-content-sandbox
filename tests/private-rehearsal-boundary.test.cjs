"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{resolve}=require("node:path");
const origin="http://127.0.0.1:18771",marker="03g7f1-local-only";
const filePaths=Object.freeze({"/":"tools/admin-center/persistent/index.html","/start.mjs":"tools/admin-center/persistent/start.mjs","/review.css":"tools/admin-center/reviewer/review.css"});
const files=Object.fromEntries(Object.entries(filePaths).map(([k,p])=>[k,readFileSync(resolve(__dirname,"..",p),"utf8")]));
const request=(path,opts={})=>new Request(origin+path,{...opts,headers:{Host:new URL(origin).host,...opts.headers}});
const api=(command,headers={})=>request("/console",{method:"POST",headers:{Origin:origin,Authorization:"Bearer synthetic","Content-Type":"application/json",...headers},body:JSON.stringify(command)});
async function fixture(){
 const {createPrivateRehearsalBoundary}=await import("../tools/content-review/dev-integration/private-boundary.mjs");
 const state={admitted:true,reads:[],checks:0,dispatches:0};
 const options={mode:"local-test",configuredOrigin:origin,configuredMarker:marker,
 verifyAdmission:async()=>{state.checks++;return state.admitted;},
 loadAsset:async path=>{state.reads.push(path);return files[path];},
 dispatch:async({bearer,command})=>{assert.equal(bearer,"synthetic");assert.equal(command.action,"list");state.dispatches++;return {items:[],now:1800000000000};}};
 return {state,options,create:createPrivateRehearsalBoundary,fetch:createPrivateRehearsalBoundary(options)};
}
test("03G.7F.1 unauthorized requests never load private assets or dispatch API",async()=>{
 const f=await fixture();f.state.admitted=false;
 for(const path of Object.keys(files)){
  const r=await f.fetch(request(path,{headers:{"cf-access-jwt-assertion":"forged"}}));
  assert.equal(r.status,403);assert.equal(await r.text(),"BLOCKED");
 }
 assert.equal((await f.fetch(api({action:"list",page:"received"}))).status,403);
 assert.equal(f.state.reads.length,0);assert.equal(f.state.dispatches,0);
});
test("03G.7F.1 exact private assets have security headers and never use public fallback",async()=>{
 const f=await fixture();
 for(const path of Object.keys(files)){
  const r=await f.fetch(request(path));assert.equal(r.status,200);assert.equal(await r.text(),files[path]);
  assert.equal(r.headers.get("cache-control"),"no-store, private");assert.equal(r.headers.get("x-content-type-options"),"nosniff");
  assert.equal(r.headers.get("access-control-allow-origin"),null);
  assert.match(r.headers.get("content-security-policy"),/frame-ancestors 'none'/);
 }
 for(const path of ["/index.html","/tools/admin-center/persistent/index.html","/docs/03g7f-selective-integration.json","/tests/fixture","/data_news.json","/favicon.ico","/review.css.map","/start.mjs/","/console/","/%73tart.mjs","/start.mjs?x=1"]){
  assert([403,404].includes((await f.fetch(request(path))).status),path);
 }
 assert.deepEqual(f.state.reads,Object.keys(files));
 assert.equal((await f.fetch(request("/",{method:"HEAD"}))).status,405);
});
test("03G.7F.1 request origin and proxy metadata cannot bypass admission",async()=>{
 const f=await fixture();
 for(const headers of [{Host:"wrong.invalid"},{Cookie:"x=y"},{"x-forwarded-host":"example.invalid"},{"x-forwarded-proto":"https"},{Forwarded:"host=example.invalid"},{"cf-access-authenticated-user-email":"fake@example.invalid"}])
  assert.equal((await f.fetch(request("/",{headers}))).status,403);
 assert.equal((await f.fetch(new Request("https://example.invalid/",{headers:{Host:"example.invalid"}}))).status,403);
 assert.equal(f.state.reads.length,0);assert.equal(f.state.checks,0);
});
test("03G.7F.1 protected API remains read only, exact and revalidates admission",async()=>{
 const f=await fixture(),list={action:"list",page:"received"};
 const r=await f.fetch(api(list));assert.equal(r.status,200);assert.deepEqual(await r.json(),{items:[],now:1800000000000});
 const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 for(const cmd of [{action:"save",page:"received",id:id(1),mandate:id(2),attempt:id(3),binding:"a".repeat(64)},{action:"write",page:"received",id:id(1),mandate:id(2),attempt:id(3),decision:"approve",reasonCode:"verified_content"}])
  assert.equal((await f.fetch(api(cmd))).status,403);
 assert.equal((await f.fetch(api({action:"logout"}))).status,400);
 assert.equal((await f.fetch(api(list,{Origin:"https://example.invalid"}))).status,403);
 assert.equal(f.state.dispatches,1);
 const boundary=f.create({...f.options,dispatch:async()=>{f.state.admitted=false;return {items:[],now:1800000000000};}});
 const blocked=await boundary(api(list));assert.equal(blocked.status,403);assert.equal(await blocked.text(),"BLOCKED");
});
test("03G.7F.1 revoked admission, missing assets and provider failures disclose no bytes",async()=>{
 const f=await fixture();
 const revoked=f.create({...f.options,loadAsset:async()=>{f.state.admitted=false;return files["/"];}});
 assert.equal((await revoked(request("/"))).status,403);
 f.state.admitted=true;
 for(const loadAsset of [async()=>undefined,async()=>"",async()=>"a".repeat(300001)])assert.equal((await f.create({...f.options,loadAsset})(request("/"))).status,503);
 const err=await f.create({...f.options,verifyAdmission:async()=>{throw Error("PRIVATE DETAIL");}})(request("/"));
 assert.equal(err.status,403);assert.equal(await err.text(),"BLOCKED");
 for(const patch of [{mode:"production"},{configuredOrigin:"https://lcm-eceme-dev.guigrigoli.workers.dev"},{configuredMarker:"wrong"},{verifyAdmission:null}])
  assert.throws(()=>f.create({...f.options,...patch}),/PRIVATE_BOUNDARY_BLOCKED/);
});
