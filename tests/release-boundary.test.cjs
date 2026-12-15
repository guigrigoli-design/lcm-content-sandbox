"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verifyPlan,publicPath}=require("../tools/content-review/dev-integration/release-boundary.cjs");
const plan=require("../docs/03g8j-release-boundary.json"),opts={mode:"local-test",configuredMarker:plan.stage};
const req=(p,headers={},o=plan.local.publicOrigin)=>new Request(o+p,{headers:{Host:new URL(o).host,...headers}});
test("03G.8J release preparation preserves NO-GO and pins composition evidence",()=>assert.equal(verifyPlan(opts).hostedAuthorized,false));
test("03G.8J rejects hosted mode and changes to release authorization or bindings",()=>{
 assert.throws(()=>verifyPlan({...opts,mode:"production"}),/RELEASE_BOUNDARY_BLOCKED/);
 for(const patch of [{deployment:"allowed"},{proposedHosted:{...plan.proposedHosted,authorized:true}},{invitesEnabled:true}])assert.throws(()=>verifyPlan({...opts,release:{...plan,...patch}}),/RELEASE_BOUNDARY_BLOCKED/);
});
test("03G.8J public routing accepts only pinned paths and numeric data or PNG query",()=>{
 assert.equal(publicPath(req("/")),"index.html");assert.equal(publicPath(req("/data_news.json?v=123")),"data_news.json");
 for(const p of ["/start.mjs","/review.css","/console","/docs/a","/index.html?v=1","/data_news.json?v=abc","/data_news.json?v=1&x=2","/%69ndex.html"])assert.equal(publicPath(req(p)),null);
});
test("03G.8J public routing rejects private origin and credential-bearing requests",()=>{
 assert.equal(publicPath(req("/",{},plan.local.privateOrigin)),null);
 for(const headers of [{Authorization:"Bearer fixture"},{Cookie:"x=y"},{"Cf-Access-Jwt-Assertion":"fixture"},{"X-Forwarded-Host":"example.invalid"},{Host:"wrong.invalid"}])assert.equal(publicPath(req("/",headers)),null);
});
