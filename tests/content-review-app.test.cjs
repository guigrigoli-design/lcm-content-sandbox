"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{generateKeyPairSync,verify}=require("node:crypto");
const {createInstallationIssuer,validToken}=require("../tools/content-review/github-app.cjs");
const {createGithubWriter}=require("../tools/content-review/writer.cjs");
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
const now=Date.parse("2026-12-08T12:00:00Z"),perms={contents:"write",pull_requests:"write",metadata:"read"};
const good={token:"ghs_TEST_SYNTHETIC",expires_at:new Date(now+3600000).toISOString(),permissions:perms,repositories:[{id:1489289295,full_name:"guigrigoli-design/lcm-content-sandbox"}]};
function fixture(overrides={},status=201){
 const calls=[],issuer=createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey,clock:()=>now,request:async(url,opt)=>{
 calls.push({url,opt});return new Response(JSON.stringify({...good,...overrides}),{status});
 }});return {issuer,calls};
}
test("JWT is RS256-signed, short-lived and scoped to one repo",async()=>{
 const f=fixture(),out=await f.issuer.mint(),{url,opt}=f.calls[0],jwt=opt.headers.Authorization.slice(7),[h,p,s]=jwt.split(".");
 assert.equal(url,"https://api.github.com/app/installations/123/access_tokens");assert.equal(opt.method,"POST");assert.equal(opt.redirect,"error");
 assert.deepEqual(JSON.parse(Buffer.from(h,"base64url")),{alg:"RS256",typ:"JWT"});
 assert.deepEqual(JSON.parse(Buffer.from(p,"base64url")),{iat:now/1000-60,exp:now/1000+480,iss:"Iv1_SYNTHETIC"});
 assert.ok(verify("RSA-SHA256",Buffer.from(h+"."+p),publicKey,Buffer.from(s,"base64url")));
 assert.deepEqual(JSON.parse(opt.body),{repository_ids:[1489289295],permissions:perms});
 assert.equal(out.expiresAt,now+3600000);assert.equal(out.token,good.token);
});
test("rejects scope, permission, expiry or malformed token deviations",async()=>{
 for(const x of [{repositories:[]},{repositories:[...good.repositories,{id:1}]},{repositories:[{id:1,full_name:good.repositories[0].full_name}]},{permissions:{...perms,administration:"write"}},{permissions:{...perms,contents:"read"}},{expires_at:new Date(now+1000).toISOString()},{expires_at:new Date(now+7200000).toISOString()},{token:"ghp_wrong"},{token:"ghs_bad\r\nheader"}])await assert.rejects(fixture(x).issuer.mint(),{message:"GITHUB_INSTALLATION_TOKEN_UNCONFIRMED"});
 await assert.rejects(fixture({},403).issuer.mint(),{message:"GITHUB_INSTALLATION_TOKEN_UNCONFIRMED"});
});
test("supports both token formats and no implicit transport",async()=>{
 for(const token of ["ghs_LEGACY","ghs_123_aaa.bbb.ccc"]){assert.equal(validToken(token),true);assert.equal((await fixture({token}).issuer.mint()).token,token);assert.doesNotThrow(()=>createGithubWriter({request:()=>{},installationToken:token}));}
 assert.throws(()=>createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey}));
 assert.throws(()=>createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey:"not-a-key",request:()=>{}}));
});
test("upstream exception cannot leak credential material",async()=>{
 const i=createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey,request:async()=>{throw Error("synthetic secret");},clock:()=>now});
 await assert.rejects(i.mint(),{message:"GITHUB_INSTALLATION_TOKEN_UNCONFIRMED"});
});

test("App composition does not mint before validated actor, digest and head; returns no credentials",async()=>{
 const {createAppSubmission}=require("../tools/content-review/app-submission.cjs"),{createReviewGate}=require("../tools/content-review/gate.cjs");
 const news=require("../data_news.json"),assets=require("../scripts/public-assets.json"),base="a".repeat(40),tree="b".repeat(40),newTree="c".repeat(40),commit="d".repeat(40),repo="guigrigoli-design/lcm-content-sandbox";
 const actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
 const rows=JSON.parse(JSON.stringify(news));rows[0].title.pt="Synthetic App proposal";
 const raw=JSON.stringify({path:"data_news.json",baseSha:base,content:JSON.stringify(rows)}),gate=createReviewGate({verifySession:async()=>actor,readSnapshot:async()=>({sha:base,rows:news,assets})});
 const plan=await gate.prepare({bearer:"synthetic",raw}),calls=[],records=[],branch="content-review/"+plan.digest;let active=true;
 const submit=createAppSubmission({app:{clientId:"Iv1_SYNTHETIC",installationId:123,privateKey,clock:()=>now,request:async(url,opt)=>{
  calls.push(url);
  if(url.endsWith("/access_tokens"))return new Response(JSON.stringify(good),{status:201});
  assert.equal(opt.headers.Authorization,"Bearer "+good.token);
  const reply=x=>new Response(JSON.stringify(x),{status:200});
  if(url.endsWith("/git/commits/"+base))return reply({sha:base,tree:{sha:tree}});
  if(url.endsWith("/git/trees"))return reply({sha:newTree});
  if(url.endsWith("/git/commits"))return reply({sha:commit,tree:{sha:newTree},parents:[{sha:base}]});
  if(url.endsWith("/git/refs"))return reply({ref:"refs/heads/"+branch,object:{sha:commit,type:"commit"}});
  if(url.endsWith("/pulls"))return reply({number:42,draft:true,state:"open",head:{ref:branch,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:base,repo:{full_name:repo}}});
  throw Error("Unexpected route");
 }},prepare:gate.prepare,verifySession:async()=>active?actor:null,readHead:async()=>base,journal:{reserve:async()=>true,record:async x=>{records.push(x);return true;}}});
 const input={bearer:"synthetic",raw,approvedDigest:plan.digest};
 active=false;await assert.rejects(submit(input),{code:"FORBIDDEN"});active=true;
 await assert.rejects(submit({...input,approvedDigest:"0".repeat(64)}),{code:"INVALID_APPROVAL"});assert.equal(calls.length,0);
 const out=await submit(input);assert.equal(out.prNumber,42);assert.equal(calls.length,6);assert.equal(records.at(-1).state,"completed");assert.ok(!JSON.stringify(out).includes(good.token));
});
