"use strict";
// Candidate for private Windows bootstrap. No account, secrets or network at import.
const {restrictTransport}=require("./sandbox-boundary.cjs");
const {restrictLocalAuth}=require("./local-executor.cjs");
const AUTH="http://127.0.0.1:54321";
const API="https://api.github.com/repos/guigrigoli-design/lcm-content-sandbox";
const denied=()=>{throw Error("BOOTSTRAP_DESTINATION_DENIED");};
function publicKeyOnly(key){
 if(typeof key!=="string")denied();
 if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return;
 try{if(JSON.parse(Buffer.from(key.split(".")[1],"base64url").toString()).role==="anon")return;}catch{}
 denied();
}
function createPreviewBootstrap({createClient,publicKey,readCredentials,readTotp,fetchImpl}={}){
 publicKeyOnly(publicKey);
 if([createClient,readCredentials,readTotp,fetchImpl].some(f=>typeof f!=="function"))throw Error("BOOTSTRAP_DEPENDENCIES_REQUIRED");
 // Independent GET-only boundary: never forward Auth or other supplied headers.
 const githubRequest=restrictTransport(async(url,opts)=>{
  if(opts.method!=="GET"||!url.startsWith(API+"/"))denied();
  return fetchImpl(url,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{
   Accept:"application/vnd.github+json","User-Agent":"LCM-preview-bootstrap","X-GitHub-Api-Version":"2022-11-28"
  }});
 });
 const localRequest=restrictLocalAuth(fetchImpl);
 const sessionFetch=async(input,opts={})=>{
  // SDK uses URL strings; reject ambiguous Request objects rather than inherit their options.
  if(typeof input!=="string"&&!(input instanceof URL))denied();
  const u=new URL(input),method=(opts.method||"GET").toUpperCase();
  if(u.origin!==AUTH||u.username||u.password||u.hash)denied();
  const allowed=(method==="POST"&&u.pathname==="/auth/v1/token"&&u.search==="?grant_type=password")||
   (method==="GET"&&u.pathname==="/auth/v1/user"&&!u.search)||
   (method==="POST"&&/^\/auth\/v1\/factors\/[0-9a-f-]{36}\/(challenge|verify)$/i.test(u.pathname)&&!u.search)||
   (method==="POST"&&u.pathname==="/auth/v1/logout"&&u.search==="?scope=local");
  if(!allowed)denied();
  return fetchImpl(u.href,{...opts,method,redirect:"error",signal:AbortSignal.timeout(15000)});
 };
 let sessionClient,attempted=false,closed=false,loggedIn=false;
 async function getBearer(){
  if(attempted||closed)throw Error("BOOTSTRAP_SINGLE_USE");
  attempted=true;
  try{
   sessionClient=createClient(AUTH,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:sessionFetch}});
   let credentials=await readCredentials();
   if(typeof credentials?.email!=="string"||typeof credentials?.password!=="string"||!credentials.email||!credentials.password)throw Error();
   let result;
   try{result=await sessionClient.auth.signInWithPassword({email:credentials.email,password:credentials.password});}finally{credentials=null;}
   if(result.error||!result.data?.session)throw Error();
   loggedIn=true;
   const factors=await sessionClient.auth.mfa.listFactors();
   const totp=factors.data?.totp?.filter(f=>f.status==="verified");
   if(factors.error||totp?.length!==1||!/^[0-9a-f-]{36}$/i.test(totp[0].id))throw Error();
   let code=await readTotp();
   if(typeof code!=="string"||!/^\d{6}$/.test(code))throw Error();
   let verified;
   try{verified=await sessionClient.auth.mfa.challengeAndVerify({factorId:totp[0].id,code});}finally{code=null;}
   const token=verified.data?.access_token;
   if(verified.error||typeof token!=="string"||!token)throw Error();
   // Executor independently verifies signature, AAL2, role and live session.
   return token;
  }catch{throw Error("BOOTSTRAP_AUTH_UNCONFIRMED");}
 }
 async function close(){
  if(closed)return;closed=true;
  try{
   if(loggedIn){const r=await sessionClient.auth.signOut({scope:"local"});if(r.error)throw Error();}
  }catch{throw Error("BOOTSTRAP_SESSION_CLOSE_UNCONFIRMED");}
  finally{sessionClient=null;loggedIn=false;}
 }
 return Object.freeze({config:Object.freeze({
  auth:Object.freeze({createClient,url:AUTH,publicKey}),githubRequest,localRequest,
  enableDraftWrites:false
 }),getBearer,close});
}
module.exports={createPreviewBootstrap};