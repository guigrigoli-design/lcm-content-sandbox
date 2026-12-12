"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{generateKeyPairSync,createHash}=require("node:crypto");
const {restrictReadTransport,verifyBlob,createInstitutionalReader}=require("../tools/content-review/institutional-read.cjs"),p=require("../tools/content-review/institutional-read-plan.json");
const API="https://api.github.com/repos/"+p.repository,MINT="https://api.github.com/app/installations/7/access_tokens",now=1760000000000;
const permissions={contents:"read",metadata:"read"},body=JSON.stringify({repository_ids:[p.repositoryId],permissions});
const opt={method:"GET",redirect:"error"},post={method:"POST",redirect:"error",body};
test("exact institutional read routes and single read-only installation mint",async()=>{
 const calls=[],request=restrictReadTransport(async(u,o)=>{calls.push([u,o.method]);return true;},7);
 for(const u of [API,API+"/git/ref/heads/main",API+"/git/commits/"+p.revision,...Object.keys(p.files).map(f=>API+"/contents/"+f+"?ref="+p.revision)])await request(u,opt);
 await request(MINT,post);
 assert.equal(calls.length,15);
 for(const [u,o] of [[API+"/git/refs",post],[API+"/pulls",post],[API+"/contents/data_access.json?ref="+p.revision,opt],[API+"/contents/data_projects.json?ref="+p.revision,opt],[API+"/contents/data_news.json?ref=main",opt],[API+"/git/ref/heads/dev",opt],[API.replace("lcm-eceme","lcm-content-sandbox"),opt],[MINT.replace("/7/","/8/"),post],[MINT,{...post,body:JSON.stringify({repository_ids:[p.repositoryId],permissions:{contents:"write",metadata:"read"}})}],[MINT,{...post,body:JSON.stringify({repository_ids:[1489289295],permissions})}],[API,{...opt,redirect:"follow"}],[API+"/../lcm-content-sandbox",opt],[API,{...opt,method:"DELETE"}]])await assert.rejects(request(u,o),/UNCONFIRMED/);
 assert.equal(calls.length,15);
});
test("blob check verifies actual bytes not just upstream sha",()=>{
 const b=Buffer.from('{"synthetic":true}'),sha=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),path="data_news.json",r={path,type:"file",encoding:"base64",sha,size:b.length,content:b.toString("base64")};
 assert.deepEqual(verifyBlob(r,path,sha),{synthetic:true});
 for(const x of [{...r,content:Buffer.from("wrong").toString("base64")},{...r,size:b.length+1},{...r,path:"data_access.json"},{...r,sha:"a".repeat(40)}])assert.throws(()=>verifyBlob(x,path,sha),/UNCONFIRMED/);
});
const privateKey=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"});
function setup(fault){
 const calls=[];
 const request=async(url,o)=>{calls.push(url);
  if(url===MINT)return new Response(JSON.stringify({token:"ghs_synthetic_reader",expires_at:new Date(now+3600000).toISOString(),permissions:fault==="permissions"?{contents:"write",metadata:"read"}:permissions,repositories:[{id:fault==="repo"?1489289295:p.repositoryId,full_name:p.repository}]}),{status:201});
  if(url===API)return new Response(JSON.stringify({id:p.repositoryId,full_name:p.repository,default_branch:"main"}));
  if(url===API+"/git/ref/heads/main")return new Response(JSON.stringify({ref:"refs/heads/main",object:{type:"commit",sha:fault==="head"?"f".repeat(40):p.revision}}));
  if(url===API+"/git/commits/"+p.revision)return new Response(JSON.stringify({sha:p.revision,tree:{sha:fault==="tree"?"f".repeat(40):p.tree}}));
  return new Response(JSON.stringify({path:Object.keys(p.files)[0],type:"file",encoding:"base64",sha:Object.values(p.files)[0],size:2,content:"e30="}));
 };
 return {calls,reader:createInstitutionalReader({app:{clientId:"synthetic_reader",installationId:7,privateKey},request,clock:()=>now})};
}
test("reject token scope, changed main, changed tree and forged blob before accepting baseline",async()=>{
 for(const [fault,n] of [["permissions",1],["repo",1],["head",3],["tree",4],["blob",5]]){const s=setup(fault);await assert.rejects(s.reader.read(),{message:"INSTITUTIONAL_READ_UNCONFIRMED"});assert.equal(s.calls.length,n);}
});
test("no write configuration or injected repository accepted",()=>{
 for(const extra of [{enableDraftWrites:true},{repository:"other"}])assert.throws(()=>createInstitutionalReader({app:{clientId:"synthetic_reader",installationId:7,privateKey},request:async()=>{},clock:()=>now,...extra}),/UNCONFIRMED/);
});
