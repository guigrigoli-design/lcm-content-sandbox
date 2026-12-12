"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{generateKeyPairSync,createHash}=require("node:crypto");
const {createCandidateService}=require("../tools/content-review/candidate-service.cjs"),{PATHS}=require("../tools/content-review/expanded-gate.cjs"),{REPO,REPO_ID}=require("../tools/content-review/expanded-boundary.cjs"),fixture=require("../tools/admin-center/fixtures.js");
const keyObject=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey;
const privateKey=keyObject.export({type:"pkcs8",format:"pem"});
const readApp={clientId:"synthetic_read",installationId:7,privateKey};
const writeApp={clientId:"synthetic_write",installationId:8,privateKey:generateKeyPairSync("rsa",{modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"})};
const actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const sha="a".repeat(40),treeSha="b".repeat(40),clock=()=>1760000000000,token="ghs_synthetic_installation_123";
function setup(overrides={}){
 const files=new Map(),tree=[],calls=[],queries=[];
 const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])];
 for(const [p,v] of [...Object.entries(PATHS).map(([p,k])=>[p,fixture.data[k]]),["scripts/public-assets.json",png]]){
  const b=Buffer.from(JSON.stringify(v)),h=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");files.set(p,{path:p,type:"file",encoding:"base64",sha:h,size:b.length,content:b.toString("base64")});tree.push({path:p,type:"blob",mode:"100644",sha:h});
 }
 for(const p of png)tree.push({path:p,type:"blob",mode:"100644",sha:"c".repeat(40)});
 const request=async(url,opt)=>{
  calls.push({url,method:opt.method,permissions:url.includes("/access_tokens")?JSON.parse(opt.body).permissions:undefined});
  if([7,8].some(id=>url==="https://api.github.com/app/installations/"+id+"/access_tokens")){
   assert.equal(opt.method,"POST");assert.deepEqual(JSON.parse(opt.body).repository_ids,[REPO_ID]);
   return new Response(JSON.stringify({token,expires_at:new Date(clock()+3600000).toISOString(),permissions:JSON.parse(opt.body).permissions,repositories:[{id:REPO_ID,full_name:REPO}]}),{status:201});
  }
  assert.equal(opt.method,"GET");assert.equal(opt.headers.Authorization,"Bearer "+token);
  const api="https://api.github.com/repos/"+REPO;assert.ok(url.startsWith(api));const r=url.slice(api.length);
  const data=r===""?{id:REPO_ID,full_name:REPO,default_branch:"main"}:r==="/git/ref/heads/main"?{ref:"refs/heads/main",object:{type:"commit",sha}}:r==="/git/commits/"+sha?{sha,tree:{sha:treeSha}}:r==="/git/trees/"+treeSha+"?recursive=1"?{sha:treeSha,truncated:false,tree}:r.startsWith("/contents/")?files.get(r.slice(10).split("?")[0]):null;
  assert.ok(data);return new Response(JSON.stringify(data));
 };
 const service=createCandidateService({verifySession:async()=>actor,request,readApp,writerQuery:async(sql,args)=>{queries.push({sql,args});return {rows:[{ok:true}]};},readerQuery:async()=>({rows:[]}),deciderQuery:async()=>({rows:[{ok:true}]}),clock,...overrides});
 return {service,calls,queries};
}
test("unauthorized request cannot mint token",async()=>{const {service,calls}=setup({verifySession:async()=>({...actor,active:false})});await assert.rejects(service.invoke("snapshot",{bearer:"synthetic"}));assert.equal(calls.length,0);});
test("draft writes disabled by default before external effects",async()=>{const {service,calls}=setup();await assert.rejects(service.invoke("submit",{bearer:"synthetic",raw:"{}",approvedDigest:"x",confirmedManifestDigest:"y"}),/DRAFT_WRITES_DISABLED/);assert.equal(calls.length,0);});
test("snapshot and candidate preparation use scoped minted token without exposing it",async()=>{const {service,calls,queries}=setup();const s=await service.invoke("snapshot",{bearer:"synthetic"});assert.equal(s.sha,sha);assert.deepEqual(s.data,fixture.data);assert.equal(JSON.stringify(s).includes(token),false);const raw=JSON.stringify({path:"data_intro.json",baseSha:sha,content:JSON.stringify({...fixture.data.intro,pt:"Texto sintético atualizado"})});const p=await service.invoke("prepare",{bearer:"synthetic",raw});assert.equal(p.writeEnabled,false);assert.equal(calls.filter(c=>c.method==="POST").length,2);assert.ok(calls.filter(c=>c.permissions).every(c=>c.permissions.contents==="read"&&c.permissions.pull_requests==="read"));assert.equal(queries.length,0);});
test("session change after mint prevents snapshot access",async()=>{let n=0;const {service,calls}=setup({verifySession:async()=>++n===1?actor:{...actor,sessionId:actor.userId}});await assert.rejects(service.invoke("snapshot",{bearer:"synthetic"}),/FORBIDDEN/);assert.equal(calls.length,1);});
test("reject unknown operation and unexpected request parameters",async()=>{const {service,calls}=setup();await assert.rejects(service.invoke("merge",{bearer:"synthetic"}));await assert.rejects(service.invoke("snapshot",{bearer:"synthetic",repository:"other"}));assert.equal(calls.length,0);});

test("reconciliation uses read token and independent reader, not writer",async()=>{let n=0;const {service,calls,queries}=setup({readerQuery:async()=>{n++;return {rows:[]};}});const result=await service.invoke("reconcile",{bearer:"synthetic",digest:"a".repeat(64)});assert.equal(result.status,"UNCONFIRMED");assert.equal(n,1);assert.equal(queries.length,0);assert.equal(calls[0].permissions.contents,"read");});
test("reject invalid observation digest before mint",async()=>{const {service,calls}=setup();await assert.rejects(service.invoke("reconcileAdmission",{bearer:"synthetic",digest:"bad"}));assert.equal(calls.length,0);});

test("disabled service rejects any writer credential and ambiguous legacy App",()=>{
 assert.throws(()=>setup({writeApp}),/Write credentials forbidden/);
 assert.throws(()=>setup({app:readApp}),/Trusted service configuration required/);
 assert.throws(()=>setup({enableDraftWrites:true}),/Separate write App required/);
});
test("enabled service rejects shared App ID, installation ID and RSA public key even across PEM encodings",()=>{
 for(const bad of [{...writeApp,clientId:readApp.clientId},{...writeApp,installationId:readApp.installationId},{...writeApp,privateKey:keyObject.export({type:"pkcs1",format:"pem"})}]){
  assert.throws(()=>setup({enableDraftWrites:true,writeApp:bad}),/App identities must be segregated/);
 }
});
test("enabled composition still mints read-only credentials for snapshots using only the reader installation",async()=>{
 const {service,calls}=setup({enableDraftWrites:true,writeApp});
 const s=await service.invoke("snapshot",{bearer:"synthetic"});assert.equal(s.sha,sha);
 const minted=calls.filter(c=>c.permissions);assert.equal(minted.length,1);
 assert.equal(minted[0].url,"https://api.github.com/app/installations/7/access_tokens");assert.equal(minted[0].permissions.contents,"read");
});
test("enabled composition uses distinct writer installation for submission dispatch; malformed proposal stops before Git mutations",async()=>{
 const {service,calls}=setup({enableDraftWrites:true,writeApp});
 await assert.rejects(service.invoke("submit",{bearer:"synthetic",raw:"{}",approvedDigest:"x",confirmedManifestDigest:"y"}));
 const minted=calls.filter(c=>c.permissions);assert.equal(minted.length,1);
 assert.equal(minted[0].url,"https://api.github.com/app/installations/8/access_tokens");assert.equal(minted[0].permissions.contents,"write");
 assert.equal(calls.filter(c=>c.method==="POST"&&!c.permissions).length,0);
});
