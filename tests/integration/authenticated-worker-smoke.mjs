// Disposable workerd test entry only; not referenced by the site distribution.
import {createWorkerBoundary} from "../../tools/content-review/institutional-identity/worker-boundary.mjs";
import identityModule from "../../tools/content-review/institutional-identity/contract.cjs";
import {exerciseRuntime} from "./jwt-vectors.mjs";
import {exerciseAccessRuntime} from "./access-vectors.mjs";
const {createIdentityContract}=identityModule;
const origin="http://127.0.0.1:18766";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const head="a".repeat(40),proposal=id(10),mandate=id(11),attempt=id(12);
const stamp=1800000000000;
const actors=Object.freeze({author:{userId:id(1),sessionId:id(2),role:"administrator"},reviewer:{userId:id(3),sessionId:id(4),role:"researcher"},revoked:{userId:id(5),sessionId:id(6),role:"coordinator"}});
function identity(){
 return createIdentityContract({mode:"local-test",now:()=>stamp,policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
  verifyToken:async token=>{
   if(!Object.hasOwn(actors,token))throw Error("invalid");
   return {...actors[token],aal:"aal2",expiresAt:stamp+60000};
  },
  readCurrent:async x=>{
   const a=Object.values(actors).find(v=>v.userId===x.userId&&v.sessionId===x.sessionId);
   if(!a)throw Error("missing");
   return {...a,domainId:1,active:true,aal:"aal2",createdAt:stamp-1000,refreshedAt:stamp-1000,cutoff:null,notAfter:null,
    sessionCount:1,deleted:false,anonymous:false,bannedUntil:null};
  }});
}
export default {async fetch(request,env){
 if(env.LCM_REHEARSAL!=="03g6u-local-only"||new URL(request.url).origin!==origin)return new Response("BLOCKED",{status:403});
 if(request.method==="GET"&&request.url===origin+"/")return new Response("READY");
 // Fixed synthetic vector self-test, confined to this workerd fixture.
 if(request.method==="GET"&&request.url===origin+"/jwt-selftest"){
  let stage="start";
  try{return Response.json(await exerciseRuntime(value=>{stage=value;}),{headers:{"Cache-Control":"no-store"}});}
  catch{console.log("03G.7B synthetic crypto self-test failed at "+stage);return Response.json({error:"JWT_VECTOR_FAILED"},{status:409,headers:{"Cache-Control":"no-store"}});}
 }
 if(request.method==="GET"&&request.url===origin+"/access-selftest"){
  try{return Response.json(await exerciseAccessRuntime(),{headers:{"Cache-Control":"no-store"}});}
  catch{console.log("03G.7F.2 Access fixture self-test failed");return Response.json({error:"ACCESS_VECTOR_FAILED"},{status:409,headers:{"Cache-Control":"no-store"}});}
 }
 const resolver=identity();
 // A fresh resolver and authorization per request; no mutable data shared by isolates.
 const boundary=createWorkerBoundary({mode:"local-test",origin,dispatch:async({bearer,command:c})=>{
  const a=await resolver.resolve(bearer),role=a.eligibleFor[0];
  if(a.userId===actors.revoked.userId)throw Error("grant revoked");
  if(role==="author"){
   if(c.page!=="mine"||c.action!=="list")throw Error("scope");
   await resolver.revalidate(bearer,a);
   return {items:[{id:proposal,kind:"news",state:"decided",title:"Notícia — versão 1",version:1}]};
  }
  if(c.page==="mine")throw Error("scope");
  const meta={profile:"Revisor",section:"received",title:"Revisão editorial"};
  await resolver.revalidate(bearer,a);
  if(c.action==="list"){
   if(c.page==="home")return {...meta,work:0,history:1,checking:0};
   const item={id:proposal,mandate,kind:"news",version:1,title:"Notícia — versão 1",expiresAt:stamp+60000,state:"receipt"};
   return {...meta,now:stamp,items:c.page==="checking"?[]:[{...item,...(c.page==="history"?{decision:"approve"}:{})}]};
  }
  if(c.id!==proposal||c.mandate!==mandate||c.attempt!==attempt)throw Error("scope");
  return {result:{state:"confirmed",id:proposal,attempt,decisionId:id(13),decision:"approve",reasonCode:"verified_content",decidedAt:new Date(stamp).toISOString(),mayRetry:false}};
 }});
 return boundary(request);
}};
