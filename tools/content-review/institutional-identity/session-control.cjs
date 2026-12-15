"use strict";
// Self-session termination contract, not an Auth provider or an administrative revoker.
const {repository}=require("../simulation-scope.cjs");
const {createAuthorizedReviewService}=require("./authority.cjs");
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const check=x=>{if(!x)throw Error("SESSION_BLOCKED");};
const ended=()=>Object.freeze({state:"ended",mayRetry:false});
const unknown=()=>Object.freeze({state:"not_confirmed",mayRetry:false});
const fields=["userId","sessionId","role","domainId","aal","createdAt","cutoff"];
function createSessionControl({mode,verifyToken,identity,readTermination,terminateSelf,now=Date.now}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&typeof identity?.resolve==="function"&&
  [verifyToken,readTermination,terminateSelf,now].every(f=>typeof f==="function"));
 async function subject(bearer){
  check(typeof bearer==="string"&&bearer.length>0&&bearer.length<=16384);
  const t=await verifyToken(bearer),clock=now();
  check(exact(t,"aal,expiresAt,sessionId,userId")&&uuid(t.userId)&&uuid(t.sessionId)&&t.aal==="aal2"&&int(clock)&&int(t.expiresAt)&&t.expiresAt>clock);
  return Object.freeze({userId:t.userId,sessionId:t.sessionId});
 }
 const same=(a,b,keys)=>keys.every(k=>a[k]===b[k]);
 async function observation(s){
  const r=structuredClone(await readTermination(s));
  if(r===null)return null; // Missing row alone does not prove a requested logout committed.
  check(exact(r,"createdAt,sessionId,state,userId")&&same(s,r,["userId","sessionId"])&&int(r.createdAt)&&r.createdAt<=now()&&
   ["active","ended"].includes(r.state));
  return r;
 }
 async function dispatch(input){
  let forwarded=false;
  try{
   check(exact(input,"bearer,command")&&exact(input.command,"action")&&["logout","session-status"].includes(input.command.action));
   const bearer=input.bearer,action=input.command.action,s=await subject(bearer);
   if(action==="session-status"){
    const r=await observation(s);
    check(same(s,await subject(bearer),["userId","sessionId"]));
    return r?.state==="ended"?ended():unknown();
   }
   const actor=await identity.resolve(bearer);
   check(same(s,actor,["userId","sessionId"])&&actor.aal==="aal2"&&actor.authorization==="not_evaluated"&&int(actor.createdAt));
   const r=await observation(s);check(r?.state==="active"&&r.createdAt===actor.createdAt);
   check(same(actor,await identity.resolve(bearer),fields)&&same(s,await subject(bearer),["userId","sessionId"]));
   // No target identifiers supplied by the caller, no global logout, no automatic retry.
   forwarded=true;
   const ack=await terminateSelf(Object.freeze({...s,createdAt:actor.createdAt}),bearer);
   check(exact(ack,"terminated")&&ack.terminated===true);
   const after=await observation(s);
   check(after?.state==="ended"&&after.createdAt===actor.createdAt&&same(s,await subject(bearer),["userId","sessionId"]));
   return ended();
  }catch{throw Error(forwarded?"SESSION_TERMINATION_UNCONFIRMED":"SESSION_BLOCKED");}
 }
 return Object.freeze({dispatch});
}
function createSessionAwareReviewService(options){
 const {mode,identity,verifyToken,readTermination,terminateSelf,now=Date.now}=options;
 const session=createSessionControl({mode,identity,verifyToken,readTermination,terminateSelf,now});
 const review=createAuthorizedReviewService(options);
 return Object.freeze({dispatch(input){
  // Separate command namespace; never pass session commands to the editorial service.
  if(["logout","session-status"].includes(input?.command?.action))return session.dispatch(input);
  return review.dispatch(input);
 }});
}
module.exports={createSessionControl,createSessionAwareReviewService};
