"use strict";
// DEV-only authorization adapter for an already deployed, read-only session RPC.
// No service-role key, database connection, listener, write, storage, or deployment.
const {createSessionVerifier}=require("./dev-supabase-session-verifier.cjs");
const origin="https://myfgimscxvczmkhxunij.supabase.co";
const rpc=origin+"/rest/v1/rpc/lcm_admin_session_valid";
const fail=()=>{throw Error("FORBIDDEN");};
async function confirmed(response){
 if(response?.status!==200||response.redirected||!response.body)fail();
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>64){void reader.cancel().catch(()=>{});fail();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
 finally{reader.releaseLock();}
 if(JSON.parse(raw)!==true)fail();
}
function createDevSessionVerifier(config,report=()=>{}){
 if(!config||Object.keys(config).length!==5||!["mode","origin","publishableKey","request","now"].every(k=>Object.hasOwn(config,k))||config.mode!=="development"||config.origin!==origin||typeof config.publishableKey!=="string"||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)||typeof config.request!=="function"||typeof config.now!=="function")throw Error("DEV_AUTH_CONFIG_REQUIRED");
 const {publishableKey,request,now}=config;
 return async bearer=>{
  // A separate verifier per invocation binds the RPC to the very same bearer
  // Auth validated. No shared mutable token or cached authorization.
  const verify=createSessionVerifier({origin,publishableKey,request,now,lookupAuthorization:async ({userId,sessionId})=>{
   const response=await request(rpc,{method:"POST",redirect:"manual",cache:"no-store",headers:{apikey:publishableKey,Authorization:"Bearer "+bearer,Accept:"application/json","Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(8000)});
   await confirmed(response);
   // lcm_admin_session_valid is authoritative for the current profile, AAL2,
   // session existence, expiry, and profile session cutoff of this JWT.
   return {userId,sessionId,role:"administrator",aal:"aal2",active:true,sessionValid:true};
  }},report);
  return verify(bearer);
 };
}
module.exports={createDevSessionVerifier};
