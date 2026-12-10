"use strict";
// Server-only candidate. No default credential, installation, transport or activation.
const {createPrivateKey,sign}=require("node:crypto");
const REPO="guigrigoli-design/lcm-content-sandbox",REPO_ID=1489289295;
const PROFILES=Object.freeze({read:Object.freeze({contents:"read",pull_requests:"read",metadata:"read"}),write:Object.freeze({contents:"write",pull_requests:"write",metadata:"read"})});
// GitHub has begun rolling out ghs_APPID_JWT as well as legacy opaque ghs_ tokens.
const TOKEN=/^ghs_[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){0,2}$/;
const validToken=t=>typeof t==="string"&&t.length<=8192&&TOKEN.test(t);
const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const fail=()=>{throw Error("GITHUB_INSTALLATION_TOKEN_UNCONFIRMED");};
function createInstallationIssuer({clientId,installationId,privateKey,request,clock=Date.now,permissionMode="write"}){
 if(typeof clientId!=="string"||!/^[A-Za-z0-9_]{1,100}$/.test(clientId)||!Number.isSafeInteger(installationId)||installationId<1||typeof request!=="function"||typeof clock!=="function")throw Error("Invalid App configuration");
 if(!Object.hasOwn(PROFILES,permissionMode))throw Error("Invalid permission mode");
 const PERMISSIONS=PROFILES[permissionMode];
 let key;try{key=createPrivateKey(privateKey);}catch{throw Error("Invalid App signing key");}
 if(key.asymmetricKeyType!=="rsa"||key.asymmetricKeyDetails?.modulusLength<2048)throw Error("RSA signing key required");
 request=require("./sandbox-boundary.cjs").restrictTransport(request,{allowMint:true,mintMode:permissionMode});
 const url="https://api.github.com/app/installations/"+installationId+"/access_tokens";
 async function mint(){
  try{
   const now=Math.floor(clock()/1000);if(!Number.isSafeInteger(now)||now<=0)fail();
   const unsigned=encode({alg:"RS256",typ:"JWT"})+"."+encode({iat:now-60,exp:now+480,iss:clientId});
   const jwt=unsigned+"."+sign("RSA-SHA256",Buffer.from(unsigned),key).toString("base64url");
   const r=await request(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-content-review","Content-Type":"application/json",Authorization:"Bearer "+jwt},body:JSON.stringify({repository_ids:[REPO_ID],permissions:PERMISSIONS})});
   if(r.status!==201||!r.body)fail();
   const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>256*1024){void reader.cancel().catch(()=>{});fail();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   const x=JSON.parse(raw),expires=Date.parse(x.expires_at),actual=clock(),p=x.permissions;
   if(!validToken(x.token)||!Number.isFinite(expires)||!Number.isFinite(actual)||expires<=actual+120000||expires>actual+3660000)fail();
   if(!p||typeof p!=="object"||Object.keys(p).length!==3||!Object.entries(PERMISSIONS).every(([k,v])=>p[k]===v))fail();
   if(!Array.isArray(x.repositories)||x.repositories.length!==1||x.repositories[0]?.id!==REPO_ID||x.repositories[0]?.full_name!==REPO)fail();
   return Object.freeze({token:x.token,expiresAt:expires});
  }catch{fail();} // Do not surface token, key, upstream body or transport error.
 }
 return Object.freeze({mint});
}
module.exports={createInstallationIssuer,validToken};
