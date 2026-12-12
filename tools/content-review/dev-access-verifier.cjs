"use strict";
// Candidate only: verify signed Cloudflare Access application JWT against pinned team and AUD.
// No cookies, bearer, personal data, or headers transmitted to the JWKS endpoint.
const {createPublicKey,verify}=require("node:crypto");
const fail=()=>{throw Error("ACCESS_DENIED");};
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function decode(s){if(!/^[A-Za-z0-9_-]+$/.test(s))fail();const b=Buffer.from(s,"base64url");if(b.toString("base64url")!==s)fail();return b;}
const parse=s=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decode(s)));
async function readKeys(response){
 if(response?.status!==200||response.redirected||!response.body)fail();
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){void reader.cancel().catch(()=>{});fail();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
 finally{reader.releaseLock();}
 const x=JSON.parse(raw);if(!Array.isArray(x?.keys)||x.keys.length<1||x.keys.length>16)fail();return x.keys;
}
function createAccessVerifier(config,report=()=>{}){
 if(!exact(config,["teamOrigin","audience","allowedEmail","request","now"])||typeof config.teamOrigin!=="string"||!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/.test(config.teamOrigin)||typeof config.audience!=="string"||!/^[a-f0-9]{64}$/.test(config.audience)||typeof config.allowedEmail!=="string"||config.allowedEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.allowedEmail)||typeof config.request!=="function"||typeof config.now!=="function")throw Error("ACCESS_CONFIG_REQUIRED");
 const {teamOrigin,audience,allowedEmail,request,now}=config;
 const timeValid=c=>{const t=now();return Number.isSafeInteger(t)&&Number.isSafeInteger(c.iat)&&Number.isSafeInteger(c.exp)&&Number.isSafeInteger(c.nbf)&&c.iat<=t+30&&c.nbf<=t&&c.exp>t&&c.exp>c.iat&&c.exp>c.nbf;};
 return async token=>{
  let stage="ACCESS_ASSERTION_FORMAT";
  try{
   if(typeof token!=="string"||token.length>16384||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))fail();
   const [h,p,s]=token.split("."),header=parse(h),claims=parse(p);
   stage="ACCESS_JWT_HEADER";
   if(!header||typeof header!=="object"||Array.isArray(header))fail();
   stage="ACCESS_HEADER_ALGORITHM";if(header.alg!=="RS256")fail();
   // RFC 7519 §5.1: typ is optional. The signed application claims, pinned
   // issuer/audience and RS256 signature still establish the token's purpose.
   stage="ACCESS_HEADER_TYPE";if(Object.hasOwn(header,"typ")&&header.typ!=="JWT")fail();
   stage="ACCESS_HEADER_KID";if(typeof header.kid!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(header.kid))fail();
   stage="ACCESS_HEADER_UNSUPPORTED";if(["crit","jku","jwk","x5u","cty","b64"].some(k=>Object.hasOwn(header,k)))fail();
   stage="ACCESS_ISSUER";if(!claims||claims.iss!==teamOrigin)fail();
   stage="ACCESS_AUDIENCE";if(!Array.isArray(claims.aud)||claims.aud.length!==1||claims.aud[0]!==audience)fail();
   stage="ACCESS_IDENTITY";if(claims.type!=="app"||typeof claims.sub!=="string"||!claims.sub||claims.sub.length>128||claims.email!==allowedEmail||Object.hasOwn(claims,"common_name"))fail();
   stage="ACCESS_LIFETIME";if(!timeValid(claims))fail();
   // Refresh public keys each request in this restricted single-user candidate.
   // Rotation needs no manual key change. No untrusted URL/key material from JWT.
   stage="ACCESS_JWKS_FETCH";
   // Workers before 2026-12-22 do not support redirect:"error" by default.
   // Manual never follows a redirect; require an unredirected 200 below.
   const response=await request(teamOrigin+"/cdn-cgi/access/certs",{method:"GET",redirect:"manual",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
   stage="ACCESS_JWKS_HTTP";
   if(response?.status!==200||response.redirected||!response.body)fail();
   stage="ACCESS_JWKS_BODY";
   const keys=await readKeys(response);
   stage="ACCESS_JWKS_KEY";
   const matches=keys.filter(k=>k?.kid===header.kid);
   if(matches.length!==1)fail();const k=matches[0];
   if(k.kty!=="RSA"||(k.alg!==undefined&&k.alg!=="RS256")||(k.use!==undefined&&k.use!=="sig")||typeof k.n!=="string"||typeof k.e!=="string"||k.n.length>1400||k.e.length>16)fail();
   const n=decode(k.n),e=decode(k.e);if(n.length<256||n.length>1024||e.length<1||n[0]===0)fail();
   stage="ACCESS_CRYPTO_IMPORT";
   const publicKey=createPublicKey({key:{kty:"RSA",n:k.n,e:k.e},format:"jwk"});
   if(publicKey.asymmetricKeyType!=="rsa"||publicKey.asymmetricKeyDetails.modulusLength<2048)fail();
   stage="ACCESS_SIGNATURE";if(!verify("RSA-SHA256",Buffer.from(h+"."+p),publicKey,decode(s)))fail();
   stage="ACCESS_LIFETIME";if(!timeValid(claims))fail();
   return Object.freeze({expiresAt:claims.exp});
  }catch{try{report(stage);}catch{}fail();}
 };
}
module.exports={createAccessVerifier};
