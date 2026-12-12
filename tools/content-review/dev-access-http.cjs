"use strict";
// Only this outer adapter may consume Access headers/cookies before the inner API.
// No Worker export, binding, asset router, hosted configuration or deployment here.
const {createAccessVerifier}=require("./dev-access-verifier.cjs"),{createDevAdminHttp}=require("./dev-admin-http.cjs");
const origin="https://lcm-eceme-dev.guigrigoli.workers.dev",paths=new Set(["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare"]);
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const reply=(status,error)=>new Response(JSON.stringify({ok:false,error}),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin"}});
function createDevAccessHttp(config,diagnostic=()=>{}){
 if(!exact(config,["admin","access"])||config.admin?.origin!==origin||config.admin?.mode!=="development")throw Error("DEV_CONFIG_REQUIRED");
 const report=code=>{try{diagnostic(code);}catch{}};
 const verify=createAccessVerifier(config.access,report),inner=createDevAdminHttp(config.admin,report);
 let inFlight=0;
 return async req=>{
  let url;try{url=new URL(req.url);}catch{return reply(400,"INVALID_REQUEST");}
  if(url.origin!==origin||url.search||url.hash||!paths.has(url.pathname))return reply(404,"NOT_FOUND");
  if(req.method!=="POST")return reply(405,"METHOD_NOT_ALLOWED");
  if(req.headers.get("origin")!==origin||["cross-site","same-site"].includes(req.headers.get("sec-fetch-site"))){report("EDGE_ORIGIN");return reply(403,"FORBIDDEN");}
  if(inFlight>=8)return reply(503,"CAPACITY_EXCEEDED");
  inFlight++;
  let stage="EDGE_ACCESS";
  try{
   const access=await verify(req.headers.get("cf-access-jwt-assertion"));
   stage="EDGE_REQUEST_REBUILD";
   // Preserve original body stream and critical validation headers. Explicit allowlist,
   // no forwarding of cookies, Access assertions, spoofed identity or proxy headers.
   const headers=new Headers();
   for(const k of ["origin","authorization","content-type","content-length","sec-fetch-site"]){const v=req.headers.get(k);if(v!==null)headers.set(k,v);}
   const clean=new Request(url.href,{method:"POST",headers,body:req.body,duplex:"half",redirect:"manual"});
   stage="EDGE_INNER";
   const result=await inner(clean);
   if(result.status===403)report("EDGE_INNER_DENIED");
   if(config.access.now()>=access.expiresAt){report("EDGE_ACCESS_EXPIRED");if(result.body)void result.body.cancel().catch(()=>{});return reply(403,"FORBIDDEN");}
   return result;
  }catch{report(stage);return reply(403,"FORBIDDEN");}
  finally{inFlight--;}
 };
}
module.exports={createDevAccessHttp};
