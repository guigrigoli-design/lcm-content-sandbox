"use strict";
// Institutional preflight reader only. No default transport, write profile, service mount or deployment.
const {createPrivateKey,sign,createHash}=require("node:crypto");
const input=require("./institutional-read-plan.json");
const P=Object.freeze({...input,files:Object.freeze({...input.files})});
const API="https://api.github.com/repos/"+P.repository;
const PERMISSIONS=Object.freeze({contents:"read",metadata:"read"});
const fail=()=>{throw Error("INSTITUTIONAL_READ_UNCONFIRMED");};
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const permission=p=>exact(p,Object.keys(PERMISSIONS))&&Object.entries(PERMISSIONS).every(([k,v])=>p[k]===v);
const paths=new Set([API,API+"/git/ref/heads/main",API+"/git/commits/"+P.revision,...Object.keys(P.files).map(p=>API+"/contents/"+p+"?ref="+P.revision)]);
const mintUrl=id=>"https://api.github.com/app/installations/"+id+"/access_tokens";
function restrictReadTransport(request,installationId){
 if(typeof request!=="function"||!Number.isSafeInteger(installationId)||installationId<1)fail();
 return async(url,opt)=>{
  if(typeof url!=="string"||opt?.redirect!=="error")fail();
  if(opt.method==="GET"){if(!paths.has(url)||opt.body!==undefined)fail();}
  else if(opt.method==="POST"&&url===mintUrl(installationId)){
   let b;try{b=JSON.parse(opt.body);}catch{fail();}
   if(!exact(b,["repository_ids","permissions"])||!Array.isArray(b.repository_ids)||b.repository_ids.length!==1||b.repository_ids[0]!==P.repositoryId||!permission(b.permissions))fail();
  }else fail();
  return request(url,opt);
 };
}
const tokenValid=t=>typeof t==="string"&&t.length<=8192&&/^ghs_[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){0,2}$/.test(t);
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
async function json(r,status,limit){
 if(r?.status!==status||!r.body)fail();
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){void reader.cancel().catch(()=>{});fail();}chunks.push(Buffer.from(value));}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}
 finally{reader.releaseLock();}
}
function verifyBlob(r,path,expected){
 if(!r||r.path!==path||r.type!=="file"||r.encoding!=="base64"||r.sha!==expected||typeof r.content!=="string"||!Number.isSafeInteger(r.size)||r.size<1||r.size>262144)fail();
 const encoded=r.content.replace(/\n/g,""),b=Buffer.from(encoded,"base64");
 if(b.toString("base64")!==encoded||b.length!==r.size||createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")!==expected)fail();
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));
}
function createInstitutionalReader(config){
 if(!exact(config,["app","request","clock"])||!exact(config.app,["clientId","installationId","privateKey"])||typeof config.clock!=="function")fail();
 const {app,clock}=config;
 if(typeof app.clientId!=="string"||!/^[A-Za-z0-9_]{1,100}$/.test(app.clientId))fail();
 const id=app.installationId,clientId=app.clientId,request=restrictReadTransport(config.request,id);
 let key;try{key=createPrivateKey(app.privateKey);}catch{fail();}
 if(key.asymmetricKeyType!=="rsa"||key.asymmetricKeyDetails?.modulusLength<2048)fail();
 const headers=token=>({Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-institutional-preflight",Authorization:"Bearer "+token});
 async function mint(){
  const now=Math.floor(clock()/1000);if(!Number.isSafeInteger(now)||now<=0)fail();
  const unsigned=enc({alg:"RS256",typ:"JWT"})+"."+enc({iat:now-60,exp:now+480,iss:clientId});
  const jwt=unsigned+"."+sign("RSA-SHA256",Buffer.from(unsigned),key).toString("base64url");
  const x=await json(await request(mintUrl(id),{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{...headers(jwt),"Content-Type":"application/json"},body:JSON.stringify({repository_ids:[P.repositoryId],permissions:PERMISSIONS})}),201,256*1024);
  const expires=Date.parse(x.expires_at),actual=clock();
  if(!tokenValid(x.token)||!Number.isFinite(expires)||!Number.isFinite(actual)||expires<=actual+120000||expires>actual+3660000||!permission(x.permissions)||!Array.isArray(x.repositories)||x.repositories.length!==1||x.repositories[0]?.id!==P.repositoryId||x.repositories[0]?.full_name!==P.repository)fail();
  return {token:x.token,expires};
 }
 async function read(){
  try{
   const {token,expires}=await mint();
   const get=async(route)=>{if(expires<=clock()+30000)fail();return json(await request(API+route,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),headers:headers(token)}),200,2*1024*1024);};
   const check=async()=>{
    const r=await get("");if(r.id!==P.repositoryId||r.full_name!==P.repository||r.default_branch!==P.branch)fail();
    const h=await get("/git/ref/heads/main");if(h.ref!=="refs/heads/main"||h.object?.type!=="commit"||h.object.sha!==P.revision)fail();
   };
   await check();const c=await get("/git/commits/"+P.revision);if(c.sha!==P.revision||c.tree?.sha!==P.tree)fail();
   const data={};for(const [p,hash] of Object.entries(P.files))data[p]=verifyBlob(await get("/contents/"+p+"?ref="+P.revision),p,hash);
   await check();
   // This data is raw legacy baseline for private preflight, NOT an admin snapshot.
   return {kind:"institutional-preflight-baseline-v1",repository:P.repository,revision:P.revision,data,writeEnabled:false,deployEnabled:false};
  }catch{fail();}
 }
 return Object.freeze({read});
}
module.exports={restrictReadTransport,verifyBlob,createInstitutionalReader};
