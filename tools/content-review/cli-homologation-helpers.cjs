"use strict";
const {createHmac}=require("node:crypto");
const AUTH="http://127.0.0.1:54321";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL=/^lcm-cli-[0-9a-f-]{36}@example\.invalid$/;
function parseStatus(raw){
 const values={};
 for(const line of raw.split(/\r?\n/)){
  const m=/^(API_URL|SUPABASE_URL|PUBLISHABLE_KEY|ANON_KEY|SERVICE_ROLE_KEY|SECRET_KEY)=(.*)$/.exec(line);
  if(m){if(Object.hasOwn(values,m[1]))throw Error("STATUS_DUPLICATE");values[m[1]]=m[2].trim().replace(/^["']|["']$/g,"");}
 }
 const url=values.API_URL||values.SUPABASE_URL,publicKey=values.PUBLISHABLE_KEY||values.ANON_KEY,service=values.SERVICE_ROLE_KEY||values.SECRET_KEY;
 if(url!==AUTH||[values.API_URL,values.SUPABASE_URL].some(x=>x&&x!==AUTH)||!publicKey||!service||publicKey===service)throw Error("LOCAL_STATUS_REQUIRED");
 return {publicKey,service};
}
function totp(secret,now=Date.now()){
 if(typeof secret!=="string"||!/^[A-Z2-7]+={0,6}$/i.test(secret)||secret.length>128)throw Error("TOTP_FORMAT");
 let n=0,b=0;const bytes=[];
 for(const c of secret.toUpperCase().replace(/=+$/,"")){
  n=(n<<5)|"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);b+=5;
  if(b>=8){b-=8;bytes.push((n>>>b)&255);}
 }
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(now/30000)));
 const mac=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),i=mac[19]&15;
 return String((mac.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,"0");
}
// Provisioning transport is distinct from the normal preview transport.
function localSetupFetch(fetchImpl){
 return async(input,opts={})=>{
  if(typeof input!=="string"&&!(input instanceof URL))throw Error("SETUP_ROUTE_DENIED");
  const u=new URL(input),m=(opts.method||"GET").toUpperCase(),p=u.pathname;
  if(u.origin!==AUTH||u.username||u.password||u.hash)throw Error("SETUP_ROUTE_DENIED");
  const allowed=(p==="/auth/v1/admin/users"&&m==="POST"&&!u.search)||
   (m==="DELETE"&&p.startsWith("/auth/v1/admin/users/")&&UUID.test(p.slice('/auth/v1/admin/users/'.length))&&!u.search)||
   (p==="/rest/v1/lcm_profiles"&&m==="POST"&&!u.search)||
   (p==="/auth/v1/token"&&m==="POST"&&u.search==="?grant_type=password")||
   (p==="/auth/v1/user"&&m==="GET"&&!u.search)||
   (p==="/auth/v1/factors"&&m==="POST"&&!u.search)||
   (m==="POST"&&/^\/auth\/v1\/factors\/[0-9a-f-]{36}\/(challenge|verify)$/i.test(p)&&!u.search)||
   (p==="/auth/v1/logout"&&m==="POST"&&u.search==="?scope=local");
  if(!allowed)throw Error("SETUP_ROUTE_DENIED");
  return fetchImpl(u.href,{...opts,method:m,redirect:"error",signal:AbortSignal.timeout(15000)});
 };
}
function validateCliResult(out,type,base){
 const path=type==="news"?"data_news.json":"data_events.json";
 if(out?.repository!=="guigrigoli-design/lcm-content-sandbox"||out.repositoryId!==1489289295||out.baseSha!==base||out.path!==path||out.requiresHumanReview!==true||!/^[0-9a-f]{64}$/.test(out.digest)||out.changes?.length!==1||out.changes[0].operation!=="update"||out.changes[0].index!==0||out.changes[0].fields?.join(",")!=="title")throw Error("CLI_RESULT_UNCONFIRMED");
 const expected=require("node:crypto").createHash("sha256").update(JSON.stringify({path,baseSha:base,content:out.content})).digest("hex");
 if(expected!==out.digest||typeof out.content!=="string"||!JSON.parse(out.content)[0]?.title?.pt?.endsWith(" — homologação local"))throw Error("CLI_RESULT_UNCONFIRMED");
 return true;
}
// Explicit local hard-delete contract, matching the verified manual recovery.
// The caller must independently confirm the exact synthetic identity and no sessions.
async function deleteSyntheticUser({id,service,confirm,fetchImpl}={}){
 if(!UUID.test(id||"")||typeof service!=="string"||!service||typeof confirm!=="function"||typeof fetchImpl!=="function")throw Error("CLEANUP_INPUT_DENIED");
 if(await confirm(id)!==true)throw Error("CLEANUP_IDENTITY_UNCONFIRMED");
 let response;
 try{
  response=await localSetupFetch(fetchImpl)(AUTH+"/auth/v1/admin/users/"+id,{
   method:"DELETE",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},
   body:JSON.stringify({should_soft_delete:false})
  });
 }catch{throw Error("CLEANUP_TRANSPORT_UNCONFIRMED");}
 const status=response?.status;
 if(status!==200&&status!==204)throw Error(Number.isInteger(status)&&status>=100&&status<=599?"CLEANUP_HTTP_"+status:"CLEANUP_RESPONSE_UNCONFIRMED");
 return status;
}
module.exports={AUTH,UUID,EMAIL,parseStatus,totp,localSetupFetch,validateCliResult,deleteSyntheticUser};