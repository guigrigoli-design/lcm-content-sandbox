"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createSelectiveComposition,publicProjection,privateHandler}=require("../tools/content-review/dev-integration/selective-composition.cjs");
const paths=require("./fixtures/site-03g8a/public-assets.json");
const plan=require("../docs/03g7f5-private-distribution.json");
function fixture(){
 const before=new Map(paths.map(p=>[p,Buffer.from("baseline:"+p)])),after=new Map(before);
 for(const p of ["data_publications.json","js/content-safety.js"])after.set(p,Buffer.from("candidate:"+p));
 return {summary:{deployment:"blocked"},paths:[...paths],readOriginal:p=>before.get(p),readAsset:p=>after.get(p)};
}
test("03G.8C public capability is exact, defensive and excludes private material",()=>{
 const input=fixture(),p=publicProjection(input);
 assert.equal(p.paths.length,79);assert.equal(p.hashes.length,79);
 for(const h of p.hashes)assert.match(h.sha256,/^[a-f0-9]{64}$/);
 for(const path of ["/","/console","/start.mjs","/review.css","tools/admin-center/private-readonly/index.html","docs/03g7f5-private-distribution.json","data_access.json","data_projects.json","../index.html","index.html?x=1"])assert.equal(p.readAsset(path),undefined);
 const expected=p.readAsset("index.html");p.readAsset("index.html").fill(0);input.readAsset("index.html").fill(1);
 assert.deepEqual(p.readAsset("index.html"),expected);assert(Object.isFrozen(p.paths));assert(Object.isFrozen(p.hashes));
 assert.equal(p.readOriginal,undefined);assert.equal(p.handlePrivate,undefined);
});
test("03G.8C public projection rejects drift, missing/duplicate/foreign paths and nonblocked scope",()=>{
 const b=fixture();
 for(const patch of [{paths:b.paths.slice(1)},{paths:[...b.paths.slice(1),b.paths[1]]},{paths:[...b.paths.slice(1),"tools/private.js"]},{summary:{deployment:"allowed"}},
 {readAsset:p=>p==="index.html"?Buffer.from("changed"):b.readAsset(p)},{readAsset:p=>p==="data_publications.json"?b.readOriginal(p):b.readAsset(p)},{readAsset:p=>p==="index.html"?undefined:b.readAsset(p)}])
 assert.throws(()=>publicProjection({...b,...patch}),/SELECTIVE_COMPOSITION_BLOCKED/);
});
test("03G.8C private handler uses fixed package, rejects anonymous and foreign requests without fallback",async()=>{
 let injected=0;
 const handle=await privateHandler({policyRevision:"7".repeat(40),authorityId:"00000000-0000-4000-8000-000000000707",
 queryLinks:async()=>({rows:[]}),queryGrants:async()=>({rows:[]}),access:{verifyToken:async()=>{throw Error("blocked");}},
 identity:{resolve:async()=>{throw Error("blocked");}},readHead:async()=>"a".repeat(40),createAdapters:async()=>{throw Error("not reached");},
 loadAsset:async()=>{injected++;return "unsafe";},configuredOrigin:"https://cienciasmilitares.org"});
 const req=(url,method="GET")=>new Request(url,{method,headers:{Host:new URL(url).host}});
 for(const route of ["/","/start.mjs","/review.css"])assert.equal((await handle(req(plan.origin+route))).status,403);
 assert.equal((await handle(req(plan.origin+"/data_news.json"))).status,404);
 assert.equal((await handle(req(plan.origin+"/console","GET"))).status,405);
 assert.equal((await handle(req("http://127.0.0.1:18772/"))).status,403);
 assert.equal((await handle(req(plan.origin+"/console","POST"))).status,403);
 assert.equal(injected,0);
});
test("03G.8C hosted mode and wrong markers are rejected before source access",async()=>{
 for(const o of [{mode:"production",configuredMarker:"03g8c-local-only"},{mode:"local-test",configuredMarker:"wrong"}])
 await assert.rejects(createSelectiveComposition(o),/SELECTIVE_COMPOSITION_BLOCKED:scope/);
});
