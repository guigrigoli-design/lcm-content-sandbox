"use strict";
// Server-only candidate. Explicit transport, project origin and current authorization lookup.
// Auth server verifies the exact bearer; decoded claims are used only after successful verification.
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const fail=()=>{const e=new Error("FORBIDDEN");e.code="FORBIDDEN";throw e;};
function createSessionVerifier({origin,publishableKey,request,lookupAuthorization,now=()=>Math.floor(Date.now()/1000)},report=()=>{}){
 if(typeof origin!=="string"||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(origin)||typeof publishableKey!=="string"||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)||typeof request!=="function"||typeof lookupAuthorization!=="function"||typeof now!=="function")throw Error("Trusted configuration required");
 const issuer=origin+"/auth/v1";
 function claims(token){
  if(typeof token!=="string"||token.length>16384||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))fail();
  const parts=token.split(".");
  const parse=s=>{const b=Buffer.from(s,"base64url");if(b.toString("base64url")!==s)fail();return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));};
  const header=parse(parts[0]),c=parse(parts[1]);
  if(!header||!["HS256","RS256","ES256"].includes(header.alg)||!c||c.iss!==issuer||c.aud!=="authenticated"||c.role!=="authenticated"||c.aal!=="aal2"||c.is_anonymous!==false||typeof c.sub!=="string"||!UUID.test(c.sub)||typeof c.session_id!=="string"||!UUID.test(c.session_id)||!Number.isSafeInteger(c.exp)||!Number.isSafeInteger(c.iat)||c.exp<=now()||c.iat>now()+30||c.exp<=c.iat||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>now())))fail();
  return c;
 }
 return async function verifySession(bearer){
  let stage="SUPABASE_CLAIMS";
  try{
   const c=claims(bearer);
   stage="SUPABASE_AUTH_USER";
   const r=await request(issuer+"/user",{method:"GET",redirect:"manual",cache:"no-store",headers:{apikey:publishableKey,Authorization:"Bearer "+bearer,Accept:"application/json"},signal:AbortSignal.timeout(8000)});
   if(r.status!==200||r.redirected||!r.body)fail();
   const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,raw="";
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){void reader.cancel().catch(()=>{});fail();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   const user=JSON.parse(raw);
   if(!user||user.id!==c.sub||user.is_anonymous!==false)fail();
   // No authority derived from user_metadata or stale app_metadata.
   stage="SUPABASE_ADMIN_RPC";
   const a=await lookupAuthorization({userId:c.sub,sessionId:c.session_id});
   if(!a||a.userId!==c.sub||a.sessionId!==c.session_id||a.role!=="administrator"||a.active!==true||a.sessionValid!==true||a.aal!=="aal2"||c.exp<=now())fail();
   return Object.freeze({userId:c.sub,sessionId:c.session_id,role:"administrator",aal:"aal2",active:true,sessionValid:true});
  }catch{try{report(stage);}catch{}fail();}
 };
}
module.exports={createSessionVerifier};
