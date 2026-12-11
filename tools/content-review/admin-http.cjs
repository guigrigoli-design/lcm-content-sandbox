"use strict";
// Web Fetch API handler, server-only. No listener, deployment, credentials or default service.
const ROUTES=Object.freeze({
 "/api/admin/snapshot":["snapshot",[]],
 "/api/admin/prepare":["prepare",["raw"]],
 "/api/admin/rehearse":["rehearse",["raw","confirmedDigest"]],
 "/api/admin/admission/prepare":["prepareAdmission",["raw"]],
 "/api/admin/submit":["submit",["raw","approvedDigest","confirmedManifestDigest"]],
 "/api/admin/admission/submit":["submitAdmission",["raw","approvedDigest"]],
 "/api/admin/reconcile":["reconcile",["digest"]],
 "/api/admin/admission/reconcile":["reconcileAdmission",["digest"]],
 "/api/admin/decision/preview":["previewDecision",["digest"]],
 "/api/admin/admission/decision/preview":["previewAdmissionDecision",["digest"]],
 "/api/admin/decision/record":["decide",["digest","decisionId","decision","reasonCode","approvedEvidenceHash"]],
 "/api/admin/admission/decision/record":["decideAdmission",["digest","decisionId","decision","reasonCode","approvedEvidenceHash"]]
});
const ERRORS=Object.freeze({FORBIDDEN:403,INVALID_REQUEST:400,INVALID_ENVELOPE:400,INVALID_CONTENT:400,INVALID_CONFIRMATION:400,INVALID_APPROVAL:400,INVALID_DECISION:400,STALE_BASE:409,STALE_EVIDENCE:409,DUPLICATE_OR_PENDING:409,REHEARSAL_MISSING_OR_DUPLICATE:409,DRAFT_WRITES_DISABLED:403,RECONCILIATION_REQUIRED:409,INSPECTION_REQUIRED:409,HISTORY_OR_RESERVATION_UNCONFIRMED:409,DECISION_UNCONFIRMED:409});
const LIMIT=300*1024;
const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","Cross-Origin-Resource-Policy":"same-origin"};
const respond=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
const error=(status,code,extra)=>respond(status,{ok:false,error:code},extra);
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
async function readBody(req,bodyTimeoutMs){
 const declared=req.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>LIMIT))throw Error("BODY_TOO_LARGE");
 if(!req.body)throw Error("INVALID_REQUEST");
 const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,text="";
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("BODY_TIMEOUT")),bodyTimeoutMs);});
 try{
  for(;;){const {done,value}=await Promise.race([reader.read(),deadline]);if(done)break;size+=value.byteLength;if(size>LIMIT)throw Error("BODY_TOO_LARGE");text+=decoder.decode(value,{stream:true});}
  return JSON.parse(text+decoder.decode());
 }catch(e){void reader.cancel().catch(()=>{});throw e;}
 finally{clearTimeout(timer);reader.releaseLock();}
}
function createAdminHandler({service,origin,enableDraftWrites=false,bodyTimeoutMs=5000,maxConcurrent=8}){
 if(typeof service?.invoke!=="function"||typeof origin!=="string"||typeof enableDraftWrites!=="boolean")throw Error("Trusted endpoint configuration required");
 if(!Number.isSafeInteger(bodyTimeoutMs)||bodyTimeoutMs<1||bodyTimeoutMs>60000||!Number.isSafeInteger(maxConcurrent)||maxConcurrent<1||maxConcurrent>128)throw Error("Invalid endpoint resource limits");
 let inFlight=0;
 const u=new URL(origin);if(u.origin!==origin||!(u.protocol==="https:"||(u.protocol==="http:"&&u.hostname==="127.0.0.1")))throw Error("Explicit same origin required");
 return async function handle(req){
  let url;try{url=new URL(req.url);}catch{return error(400,"INVALID_REQUEST");}
  if(url.origin!==origin||url.search||url.hash||!Object.hasOwn(ROUTES,url.pathname))return error(404,"NOT_FOUND");
  if(req.method!=="POST")return error(405,"METHOD_NOT_ALLOWED",{Allow:"POST"});
  if(req.headers.get("origin")!==origin||["cross-site","same-site"].includes(req.headers.get("sec-fetch-site")))return error(403,"FORBIDDEN");
  if(req.headers.has("cookie"))return error(400,"COOKIE_AUTH_NOT_SUPPORTED");
  const auth=req.headers.get("authorization")||"",m=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(auth);
  if(!m||m[1].length>16384)return error(401,"AUTH_REQUIRED",{"WWW-Authenticate":"Bearer"});
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get("content-type")||""))return error(415,"UNSUPPORTED_MEDIA_TYPE");
  const [operation,keys]=ROUTES[url.pathname];
  if(!enableDraftWrites&&["submit","submitAdmission"].includes(operation))return error(403,"DRAFT_WRITES_DISABLED");
  if(inFlight>=maxConcurrent)return error(503,"CAPACITY_EXCEEDED",{"Retry-After":"1"});
  inFlight++;
  try{
  let input;try{input=await readBody(req,bodyTimeoutMs);}catch(e){return e.message==="BODY_TOO_LARGE"?error(413,"BODY_TOO_LARGE"):e.message==="BODY_TIMEOUT"?error(408,"BODY_TIMEOUT"):error(400,"INVALID_REQUEST");}
  if(!exact(input,keys)||keys.some(k=>typeof input[k]!=="string"))return error(400,"INVALID_REQUEST");
  try{
   const result=await service.invoke(operation,{bearer:m[1],...input});
   // Service contract returns approved response shapes, never credentials.
   if(!result||typeof result!=="object"||Array.isArray(result))return error(503,"SERVICE_UNCONFIRMED");
   return respond(200,{ok:true,data:result});
  }catch(e){const c=e?.code||e?.message;return Object.hasOwn(ERRORS,c)?error(ERRORS[c],c):error(503,"SERVICE_UNCONFIRMED");}
  }finally{inFlight--;}
 };
}
module.exports={createAdminHandler,ROUTES};
