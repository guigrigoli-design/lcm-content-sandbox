"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createPrivatePackage}=require("../tools/content-review/dev-integration/private-package.cjs");
const plan=require("../docs/03g7f5-private-distribution.json");
const options={mode:"local-test",configuredMarker:"03g7f5-local-only"};
test("03G.7F.5 private package only serves pinned read-only assets",async()=>{
 const p=createPrivatePackage(options),html=await p.loadAsset("/"),js=await p.loadAsset("/start.mjs");
 assert.match(html,/SOMENTE LEITURA/);assert.match(html,/maxlength="16384"/);
 assert.match(js,/action:"list",page:"received"/);
 assert.doesNotMatch(js,/action:\s*["'](?:save|write|logout)["']|localStorage|sessionStorage|indexedDB|document\.cookie|innerHTML/);
 assert.match(await p.loadAsset("/review.css"),/\{/);
 for(const route of ["/index.html","/docs/03g7f5-private-distribution.json","/console","/tools/admin-center/persistent/start.mjs","/data_news.json","/start.mjs?x=1","/tests/fixture","/../start.mjs"])
  assert.equal(await p.loadAsset(route),undefined);
});
test("03G.7F.5 packaging refuses altered targets, routes, hashes and enabled deployment",()=>{
 for(const patch of [{deployment:"allowed"},{invitesEnabled:true},{mutationsEnabled:true},{origin:"https://cienciasmilitares.org"},{target:{...plan.target,worker:"lcm-eceme-prod"}},{target:{...plan.target,status:"configured"}},
  {assets:plan.assets.slice(0,2)},{assets:[...plan.assets,{route:"/extra",path:"docs/private.md",gitBlob:"a".repeat(40)}]},
  {assets:plan.assets.map((a,i)=>i? a:{...a,path:"docs/03g7f5-private-distribution.json"})},
  {assets:plan.assets.map((a,i)=>i? a:{...a,gitBlob:"a".repeat(40)})},
  {entrypoint:{...plan.entrypoint,gitBlob:"a".repeat(40)}}]){
  assert.throws(()=>createPrivatePackage({...options,plan:{...plan,...patch}}),/PRIVATE_PACKAGE_BLOCKED/);
 }
 assert.throws(()=>createPrivatePackage({...options,mode:"production"}),/PRIVATE_PACKAGE_BLOCKED/);
});
test("03G.7F.5 persistent private composition requires separate local readers and marker",async()=>{
 const {createPersistentPrivateBoundary}=await import("../tools/content-review/dev-integration/persistent-private-boundary.mjs");
 const q=async()=>({rows:[]}),base={mode:"local-test",configuredOrigin:plan.origin,configuredMarker:plan.stage,policyRevision:"7".repeat(40),authorityId:"00000000-0000-4000-8000-000000000707",queryLinks:q,queryGrants:async()=>({rows:[]}),
 access:{verifyToken:async()=>{throw Error("blocked");}},identity:{resolve:async()=>{throw Error("blocked");}},readHead:async()=>"a".repeat(40),createAdapters:async()=>{throw Error("not reached");},loadAsset:createPrivatePackage(options).loadAsset};
 for(const patch of [{mode:"production"},{configuredMarker:"wrong"},{configuredOrigin:"https://lcm-eceme-dev.guigrigoli.workers.dev"}])
  assert.throws(()=>createPersistentPrivateBoundary({...base,...patch}),/PERSISTENT_PRIVATE_BLOCKED/);
 assert.throws(()=>createPersistentPrivateBoundary({...base,queryGrants:q}),/REGISTRY_UNAVAILABLE/);
 const f=createPersistentPrivateBoundary(base);
 assert.equal((await f(new Request(plan.origin+"/",{headers:{Host:new URL(plan.origin).host}}))).status,403);
});
