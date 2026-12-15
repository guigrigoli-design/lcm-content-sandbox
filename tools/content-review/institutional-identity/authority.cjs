"use strict";
// Authorization contract: trusted source of explicitly issued records, not an issuer.
// No institutional human authority, default grant, mutable cache or write API.
const {repository}=require("../simulation-scope.cjs");
const {createStatelessService}=require("../distributed-checkpoint/stateless.cjs");
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const sha=x=>typeof x==="string"&&/^[0-9a-f]{40}$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const check=x=>{if(!x)throw Error("AUTHORITY_UNAVAILABLE");};
const scopeFields=["userId","sessionId","role","head","action","page","proposal","mandate"];
const actorFields=["userId","sessionId","role","domainId","aal","cutoff","createdAt"];
const same=(a,b,fields)=>fields.every(k=>a[k]===b[k]);
function validScope(s,a){
 check(exact(s,"action,head,mandate,page,proposal,role,sessionId,userId")&&uuid(s.userId)&&uuid(s.sessionId)&&sha(s.head)&&
  a?.userId===s.userId&&a.sessionId===s.sessionId&&a.aal==="aal2"&&a.authorization==="not_evaluated"&&
  Array.isArray(a.eligibleFor)&&a.eligibleFor.length===1&&a.eligibleFor[0]===s.role&&
  int(a.createdAt)&&(a.cutoff===null||int(a.cutoff)&&a.cutoff<a.createdAt)&&
  (a.domainId===null||[1,2,3].includes(a.domainId))&&(a.role!=="coordinator"||a.domainId!==null));
 if(s.role==="author"){
  check(a.role==="administrator"&&s.page==="mine"&&s.action==="list"&&s.proposal===null&&s.mandate===null);return;
 }
 check(s.role==="reviewer"&&["researcher","coordinator"].includes(a.role)&&s.page==="received");
 if(s.action==="list")check(s.proposal===null&&s.mandate===null);
 else check(["open","status","save","write","read"].includes(s.action)&&uuid(s.proposal)&&uuid(s.mandate));
}
function createAuthorityContract({mode,authorityId,policyRevision,readAuthorization,now=Date.now}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&uuid(authorityId)&&sha(policyRevision)&&
  typeof readAuthorization==="function"&&typeof now==="function");
 async function evaluate(scope,actor){
  try{
   const s=structuredClone(scope),a=structuredClone(actor);
   validScope(s,a);
   // Exact lookup only; a provider must return existing records, never mint from s.
   const snapshot=structuredClone(await readAuthorization(Object.freeze(s)));
   const t=now();check(int(t)&&a.createdAt<=t&&exact(snapshot,"authority,grants")&&
    Array.isArray(snapshot.grants)&&snapshot.grants.length===1);
   const issuer=snapshot.authority,g=snapshot.grants[0];
   check(exact(issuer,"active,id,kind,policyRevision,revokedAt,validFrom,validUntil")&&
    issuer.id===authorityId&&issuer.id!==a.userId&&issuer.kind==="rehearsal-only"&&issuer.active===true&&issuer.revokedAt===null&&
    issuer.policyRevision===policyRevision&&int(issuer.validFrom)&&int(issuer.validUntil)&&issuer.validFrom<=t&&t<issuer.validUntil);
   check(exact(g,"authorityId,createdAt,cutoff,domainId,expiresAt,grantedAt,id,policyRevision,profileRole,revokedAt,scope")&&uuid(g.id)&&
    g.authorityId===authorityId&&g.policyRevision===policyRevision&&g.revokedAt===null&&
    exact(g.scope,"action,head,mandate,page,proposal,role,sessionId,userId")&&same(s,g.scope,scopeFields)&&
    g.profileRole===a.role&&g.domainId===a.domainId&&g.createdAt===a.createdAt&&g.cutoff===a.cutoff&&
    int(g.grantedAt)&&int(g.expiresAt)&&g.grantedAt>=a.createdAt&&g.grantedAt>=issuer.validFrom&&
    g.grantedAt<=t&&t<g.expiresAt&&g.expiresAt<=issuer.validUntil&&g.expiresAt-g.grantedAt<=300000);
   const grant=Object.freeze({...s,id:g.id,active:true,grantedAt:g.grantedAt,expiresAt:g.expiresAt});
   // Stable evidence within a command; no sensitive metadata returned on the wire.
   const evidence=JSON.stringify([issuer.id,issuer.policyRevision,issuer.validFrom,issuer.validUntil,g.id,g.grantedAt,g.expiresAt,
    ...scopeFields.map(k=>s[k]),...actorFields.map(k=>a[k])]);
   return Object.freeze({grant,evidence});
  }catch{throw Error("AUTHORITY_UNAVAILABLE");}
 }
 return Object.freeze({evaluate});
}
function createAuthorizedReviewService({mode,identity,authority,readHead,createAdapters,now=Date.now}){
 check(mode==="local-test"&&typeof identity?.resolve==="function"&&typeof authority?.evaluate==="function"&&
  [readHead,createAdapters,now].every(f=>typeof f==="function"));
 return Object.freeze({async dispatch(input){
  try{
   check(exact(input,"bearer,command")&&typeof input.bearer==="string"&&input.bearer.length>0&&input.bearer.length<=16384);
   const bearer=input.bearer,command=structuredClone(input.command);
   let first;
   const service=createStatelessService({mode,identity,readHead,createAdapters,now,authorize:async scope=>{
    const actor=await identity.resolve(bearer);
    const {grant,evidence}=await authority.evaluate(scope,actor);
    // Recheck identity after lookup, and prevent a changed grant/authority
    // from being accepted partway through an operation.
    check(same(actor,await identity.resolve(bearer),actorFields)&&await readHead(repository)===scope.head);
    if(first!==undefined)check(first===evidence);else first=evidence;
    return grant;
   }});
   return await service.dispatch({bearer,command});
  }catch(e){throw Error(e?.message==="STATELESS_MUTATION_UNCONFIRMED"?"STATELESS_MUTATION_UNCONFIRMED":"STATELESS_BLOCKED");}
 }});
}
module.exports={createAuthorityContract,createAuthorizedReviewService};
