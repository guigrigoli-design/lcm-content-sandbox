"use strict";
// Local synthetic composition only. No listener, hosted credentials or default transport.
const {generateKeyPairSync}=require("node:crypto");
const {createLocalPools}=require("./local-pools.cjs");
const {createAuthorizationLookup}=require("./postgres-adapters.cjs");
const {createSessionVerifier}=require("./supabase-session-verifier.cjs");
const {createCandidateService}=require("./candidate-service.cjs");
const {createAdminHandler}=require("./admin-http.cjs");
const AUTH_ORIGIN="https://synthetic.supabase.co";
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
async function createLocalRuntime(config){
 if(!exact(config,["database","origin","authFixture","githubFixture","httpLimits","clock"])||!exact(config.database,["Pool","host","port","database","credentials","limits"])||!exact(config.httpLimits,["bodyTimeoutMs","maxConcurrent"])||typeof config.clock!=="function"||typeof config.authFixture!=="function"||typeof config.githubFixture!=="function"||config.authFixture===globalThis.fetch||config.githubFixture===globalThis.fetch)throw Error("Explicit synthetic runtime configuration required");
 const origin=new URL(config.origin);
 if(origin.origin!==config.origin||origin.protocol!=="http:"||origin.hostname!=="127.0.0.1"||!origin.port)throw Error("Loopback HTTP origin required");
 const clock=config.clock,authFixture=config.authFixture,githubFixture=config.githubFixture;
 // No external App key accepted: synthetic identity and ephemeral RSA key only.
 const readApp={clientId:"synthetic_local_reader",installationId:7,privateKey:generateKeyPairSync("rsa",{modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"})};
 const authRequest=async(url,opt)=>{
  if(url!==AUTH_ORIGIN+"/auth/v1/user"||opt.method!=="GET"||opt.redirect!=="error")throw Error("SYNTHETIC_TRANSPORT_DENIED");
  return authFixture(url,opt);
 };
 const githubRequest=async(url,opt)=>{
  if(opt?.method==="POST"){
   if(url!=="https://api.github.com/app/installations/7/access_tokens"||JSON.parse(opt.body).permissions.contents!=="read"||JSON.parse(opt.body).permissions.pull_requests!=="read")throw Error("SYNTHETIC_TRANSPORT_DENIED");
  }else if(opt?.method!=="GET"||!/^https:\/\/api\.github\.com\/repos\/guigrigoli-design\/lcm-content-sandbox(?:\/|$)/.test(url))throw Error("SYNTHETIC_TRANSPORT_DENIED");
  return githubFixture(url,opt);
 };
 const pools=createLocalPools(config.database);
 try{
  const verifySession=createSessionVerifier({origin:AUTH_ORIGIN,publishableKey:"sb_publishable_synthetic",request:authRequest,lookupAuthorization:createAuthorizationLookup({query:pools.authorizationQuery}),now:()=>Math.floor(clock()/1000)});
  const service=createCandidateService({verifySession,request:githubRequest,readApp,writerQuery:pools.writerQuery,readerQuery:pools.readerQuery,deciderQuery:pools.deciderQuery,clock,enableDraftWrites:false});
  const handler=createAdminHandler({service,origin:config.origin,enableDraftWrites:false,...config.httpLimits});
  let closing,closed=false;const active=new Set();
  function handle(req){
   if(closed)return Promise.resolve(new Response(JSON.stringify({ok:false,error:"RUNTIME_CLOSED"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}}));
   const work=Promise.resolve().then(()=>handler(req));active.add(work);
   return work.finally(()=>active.delete(work));
  }
  function close(){
   if(closing)return closing;
   closed=true;
   closing=Promise.allSettled([...active]).then(()=>pools.close());
   return closing;
  }
  return Object.freeze({handle,close});
 }catch{try{await pools.close();}catch{}throw Error("LOCAL_RUNTIME_UNCONFIRMED");}
}
module.exports={createLocalRuntime};
