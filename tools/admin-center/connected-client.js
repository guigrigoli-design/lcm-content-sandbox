/* Server-connected candidate client; no default token, transport or persistence. */
(function(factory){if(typeof module!=="undefined"&&module.exports)module.exports=factory();else globalThis.LCMAdminClient=factory();})(function(){
 "use strict";
 const routes=Object.freeze({snapshot:["snapshot",[]],prepare:["prepare",["raw"]],rehearse:["rehearse",["raw","confirmedDigest"]],prepareAdmission:["admission/prepare",["raw"]],submit:["submit",["raw","approvedDigest","confirmedManifestDigest"]],submitAdmission:["admission/submit",["raw","approvedDigest"]],reconcile:["reconcile",["digest"]],reconcileAdmission:["admission/reconcile",["digest"]],previewDecision:["decision/preview",["digest"]],previewAdmissionDecision:["admission/decision/preview",["digest"]],decide:["decision/record",["digest","decisionId","decision","reasonCode","approvedEvidenceHash"]],decideAdmission:["admission/decision/record",["digest","decisionId","decision","reasonCode","approvedEvidenceHash"]]});
 const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
 const fail=code=>{const e=Error(code);e.code=code;throw e;};
 function createClient({request,getToken,onAuthFailure=()=>{}}){
  if(![request,getToken,onAuthFailure].every(x=>typeof x==="function"))throw Error("Explicit client dependencies required");
  let busy=false,epoch=0;
  return Object.freeze({invalidate(){epoch++;},async invoke(op,body={}){
   if(!Object.hasOwn(routes,op)||!exact(body,routes[op][1])||Object.values(body).some(x=>typeof x!=="string"))fail("INVALID_REQUEST");
   if(busy)fail("REQUEST_IN_PROGRESS");busy=true;const version=epoch;
   const check=()=>{if(version!==epoch)fail("SESSION_CHANGED");};
   try{
    const token=await getToken();check();if(typeof token!=="string"||token.length>16384||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)){onAuthFailure();fail("AUTH_REQUIRED");}
    const raw=JSON.stringify(body);if(new TextEncoder().encode(raw).length>300*1024)fail("BODY_TOO_LARGE");
    let response;try{response=await request("/api/admin/"+routes[op][0],{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:raw,credentials:"omit",cache:"no-store",redirect:"error",mode:"same-origin",signal:AbortSignal.timeout(30000)});}catch{fail("SERVICE_UNCONFIRMED");}
    check();if(response.status===401){onAuthFailure();fail("AUTH_REQUIRED");}
    if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")||"")||!response.body)fail("SERVICE_UNCONFIRMED");
    let text="",size=0;const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4*1024*1024){void reader.cancel().catch(()=>{});fail("SERVICE_UNCONFIRMED");}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}catch{fail("SERVICE_UNCONFIRMED");}finally{reader.releaseLock();}
    check();let result;try{result=JSON.parse(text);}catch{fail("SERVICE_UNCONFIRMED");}
    if(response.status!==200||result?.ok!==true){const code=typeof result?.error==="string"&&/^[A-Z_]{1,64}$/.test(result.error)?result.error:"SERVICE_UNCONFIRMED";if(code==="FORBIDDEN"||code==="AUTH_REQUIRED")onAuthFailure();fail(code);}
    if(!result.data||typeof result.data!=="object"||Array.isArray(result.data))fail("SERVICE_UNCONFIRMED");return result.data;
   }finally{busy=false;}
  }});
 }
 return Object.freeze({createClient,routes});
});
