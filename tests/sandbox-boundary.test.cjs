"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {REPO,REPO_ID,restrictTransport}=require("../tools/content-review/sandbox-boundary.cjs");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const {createGithubWriter}=require("../tools/content-review/writer.cjs");
const base="a".repeat(40),digest="b".repeat(64),api="https://api.github.com/repos/"+REPO;
const post=(body)=>({method:"POST",redirect:"error",body:JSON.stringify(body)}),get={method:"GET",redirect:"error"};
test("sandbox boundary denies cross-repo, redirect, merge, delete, and unauthorized paths",async()=>{
 const calls=[],send=restrictTransport(async(...args)=>{calls.push(args);return true;},{allowMint:true,allowWrite:true});
 const mint="https://api.github.com/app/installations/123/access_tokens",permissions={contents:"write",pull_requests:"write",metadata:"read"};
 for(const [url,opt] of [
 ["https://api.github.com/repos/guigrigoli-design/lcm-eceme/git/ref/heads/main",get],
 [api+"/git/ref/heads/main",{...get,redirect:"follow"}],
 [api+"/pulls/1/merge",{method:"PUT",redirect:"error"}],
 [api+"/git/refs/heads/main",{method:"DELETE",redirect:"error"}],
 [api+"/git/refs",post({ref:"refs/heads/main",sha:base})],
 [api+"/git/trees",post({base_tree:base,tree:[{path:".github/workflows/deploy.yml",mode:"100644",type:"blob",content:"x"}]})],
 [api+"/pulls",post({base:"main",head:"content-review/"+digest,draft:false,maintainer_can_modify:false})],
 [mint,post({repository_ids:[1137151282],permissions})],
 [mint,post({repository_ids:[REPO_ID,1137151282],permissions})],
 [mint,post({repository_ids:[REPO_ID],permissions:{...permissions,administration:"write"}})],
 ["https://example.invalid/git/refs",post({ref:"refs/heads/content-review/"+digest,sha:base})]
 ])await assert.rejects(send(url,opt),{message:"SANDBOX_TRANSPORT_DENIED"});
 assert.equal(calls.length,0);
 await send(api+"/git/ref/heads/main",get);
 await send(mint,post({repository_ids:[REPO_ID],permissions}));
 await send(api+"/git/refs",post({ref:"refs/heads/content-review/"+digest,sha:base}));
 assert.equal(calls.length,3);
});
test("reader cannot mint or write",async()=>{
 const send=restrictTransport(async()=>true);
 await assert.rejects(send(api+"/git/refs",post({ref:"refs/heads/content-review/"+digest,sha:base})));
 await assert.rejects(send("https://api.github.com/app/installations/123/access_tokens",post({repository_ids:[REPO_ID],permissions:{contents:"write",pull_requests:"write",metadata:"read"}})));
});
test("both synthetic data types prepare a sandbox-only plan; cross-repository plan fails before transport",async()=>{
 const f=require("./fixtures/content-sandbox.json"),actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
 for(const [path,rows] of [["data_news.json",f.news],["data_events.json",f.events]]){
  const proposed=JSON.parse(JSON.stringify(rows));proposed[0].title.pt+=" - revisão";
  const gate=createReviewGate({verifySession:async()=>actor,readSnapshot:async()=>({sha:base,rows,assets:f.assets})});
  const plan=await gate.prepare({bearer:"synthetic",raw:JSON.stringify({path,baseSha:base,content:JSON.stringify(proposed)})});
  assert.equal(plan.repository,REPO);assert.equal(plan.requiresHumanReview,true);assert.equal(plan.changes.length,1);
  let calls=0;const writer=createGithubWriter({installationToken:"ghs_SYNTHETIC",request:async()=>{calls++;throw Error("unexpected");}});
  await assert.rejects(writer.baseTree({...plan,repository:"guigrigoli-design/lcm-eceme"}),{message:"INVALID_PLAN"});assert.equal(calls,0);
 }
});
