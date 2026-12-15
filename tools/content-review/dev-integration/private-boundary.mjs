// Local-only candidate for a separate private asset boundary.
// No hosted Access verifier, hosted configuration, public asset fallback or mutation.
import {createPersistentFetchBoundary} from "../distributed-checkpoint/fetch-boundary.mjs";
const origin="http://127.0.0.1:18771", marker="03g7f1-local-only";
const routes=Object.freeze({"/":"text/html; charset=utf-8","/start.mjs":"text/javascript; charset=utf-8","/review.css":"text/css; charset=utf-8"});
const base=Object.freeze({"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff",
 "Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin","X-Frame-Options":"DENY",
 "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
const deny=(status=403)=>new Response("BLOCKED",{status,headers:{...base,"Content-Type":"text/plain; charset=utf-8"}});
const check=x=>{if(!x)throw Error("PRIVATE_BOUNDARY_BLOCKED");};
export function createPrivateRehearsalBoundary({mode,configuredOrigin,configuredMarker,verifyAdmission,loadAsset,dispatch}){
 check(mode==="local-test"&&configuredOrigin===origin&&configuredMarker===marker&&[verifyAdmission,loadAsset,dispatch].every(f=>typeof f==="function"));
 const api=createPersistentFetchBoundary({mode,origin,dispatch});
 return async request=>{
  try{
   const u=new URL(request.url),h=request.headers;
   if(u.origin!==origin||h.get("host")!==u.host||u.search||u.hash||h.has("cookie")||
    ["x-forwarded-host","x-forwarded-proto","forwarded","cf-access-authenticated-user-email"].some(k=>h.has(k)))return deny();
   const asset=Object.hasOwn(routes,u.pathname);
   if(!asset&&u.pathname!=="/console")return deny(404);
   if(asset&&request.method!=="GET"||!asset&&request.method!=="POST")return deny(405);
   // Trust only a server-injected verifier. A client-supplied assertion/header
   // is never a successful admission by itself. Evaluate every request.
   const admission=await verifyAdmission(request);
   if(admission!==true)return deny();
   if(!asset){
    const result=await api(request);
    if(await verifyAdmission(request)!==true)return deny();
    return result;
   }
   const data=await loadAsset(u.pathname);
   if(typeof data!=="string"||data.length===0||new TextEncoder().encode(data).length>300000)return deny(503);
   if(await verifyAdmission(request)!==true)return deny();
   return new Response(data,{status:200,headers:{...base,"Content-Type":routes[u.pathname]}});
  }catch{return deny();}
 };
}
