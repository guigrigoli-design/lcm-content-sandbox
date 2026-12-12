"use strict";
// Worker factory: only DEV, only three administrative routes. Actual snapshot supplied privately.
const {createDevAccessHttp}=require("../content-review/dev-access-http.cjs");
const ORIGIN="https://lcm-eceme-dev.guigrigoli.workers.dev",AUTH="https://myfgimscxvczmkhxunij.supabase.co";
// Internal diagnostic only; no exception text, request contents, or identity.
const codes=new Set(["ACCESS_ASSERTION_FORMAT","ACCESS_JWT_HEADER","ACCESS_HEADER_ALGORITHM","ACCESS_HEADER_TYPE","ACCESS_HEADER_KID","ACCESS_HEADER_UNSUPPORTED","ACCESS_ISSUER","ACCESS_AUDIENCE","ACCESS_IDENTITY","ACCESS_LIFETIME","ACCESS_JWKS_FETCH","ACCESS_JWKS_HTTP","ACCESS_JWKS_BODY","ACCESS_JWKS_KEY","ACCESS_CRYPTO_IMPORT","ACCESS_SIGNATURE","SUPABASE_CLAIMS","SUPABASE_AUTH_USER","SUPABASE_ADMIN_RPC","EDGE_ORIGIN","EDGE_ACCESS","EDGE_REQUEST_REBUILD","EDGE_INNER","EDGE_INNER_DENIED","EDGE_ACCESS_EXPIRED"]);
const report=code=>{if(codes.has(code))console.warn("LCM_DEV_AUTH_DIAG "+code);};
const paths=new Set(["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare"]);
const reply=(status,error)=>new Response(JSON.stringify({ok:false,error}),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
function createWorker(snapshot){
 // Serialized from a private bundled module, never an asset or request-supplied snapshot.
 const raw=Buffer.from(JSON.stringify(snapshot));
 let cached=null;
 return Object.freeze({async fetch(req,env){
  const u=new URL(req.url);if(u.origin!==ORIGIN)return reply(404,"NOT_FOUND");
  if(u.pathname==="/api"||u.pathname.startsWith("/api/")){
   if(!paths.has(u.pathname))return reply(404,"NOT_FOUND");
   try{
    // Cloudflare bindings are trusted config. Never initialize from client headers.
    const cfg=[env.LCM_DEV_PUBLISHABLE_KEY,env.LCM_DEV_SNAPSHOT_DIGEST,env.LCM_ACCESS_TEAM_ORIGIN,env.LCM_ACCESS_AUDIENCE,env.LCM_ACCESS_ALLOWED_EMAIL];
    if(!cached||cfg.some((v,i)=>v!==cached.cfg[i])){
     const now=()=>Math.floor(Date.now()/1000),request=(url,opt)=>fetch(url,opt);
     const handler=createDevAccessHttp({admin:{mode:"development",origin:ORIGIN,authOrigin:AUTH,publishableKey:cfg[0],request,now,snapshotRaw:raw,expectedDigest:cfg[1]},access:{teamOrigin:cfg[2],audience:cfg[3],allowedEmail:cfg[4],request,now}},report);
     cached={cfg,handler};
    }
    return await cached.handler(req);
   }catch{return reply(503,"SERVICE_UNCONFIRMED");}
  }
  // Static traffic is covered by the separately configured Access application.
  if(!["GET","HEAD"].includes(req.method)||!env.ASSETS?.fetch)return reply(404,"NOT_FOUND");
  return env.ASSETS.fetch(req);
 }});
}
module.exports={createWorker};
