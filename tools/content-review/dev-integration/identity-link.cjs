"use strict";
// The registry is a trusted reader of preexisting explicit one-to-one links.
// This module does not create, renew or revoke identities or institutional grants.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const int=x=>Number.isSafeInteger(x)&&x>=0;
const check=x=>{if(!x)throw Error("IDENTITY_LINK_UNAVAILABLE");};
const accessIssuer="https://lcm-access-synthetic.invalid",accessAudience="a".repeat(64);
const authIssuer="https://lcm-synthetic.invalid/auth/v1";
const fields=["userId","sessionId","role","domainId","aal","createdAt","cutoff"];
function createIdentityLink({mode,policyRevision,readLinks,now=Date.now}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&
  typeof policyRevision==="string"&&/^[0-9a-f]{40}$/.test(policyRevision)&&typeof readLinks==="function"&&typeof now==="function");
 async function evaluate(access,actor){
  try{
   const a=structuredClone(access),s=structuredClone(actor);
   check(exact(a,"accessSubject,expiresAt")&&uuid(a.accessSubject)&&int(a.expiresAt)&&uuid(s?.userId)&&uuid(s.sessionId)&&s.aal==="aal2");
   const query=Object.freeze({accessIssuer,accessAudience,authIssuer,accessSubject:a.accessSubject,userId:s.userId});
   // Provider returns every record currently matching either side in this namespace,
   // including revoked records if still effective in its current-record view.
   const rows=structuredClone(await readLinks(query)),t=now();
   check(int(t)&&a.expiresAt>t&&Array.isArray(rows)&&rows.length===1);
   const r=rows[0];
   check(exact(r,"accessAudience,accessIssuer,accessSubject,authIssuer,id,policyRevision,revokedAt,userId,validFrom,validUntil")&&uuid(r.id)&&
    Object.keys(query).every(k=>r[k]===query[k])&&r.policyRevision===policyRevision&&r.revokedAt===null&&
    int(r.validFrom)&&int(r.validUntil)&&r.validFrom<=t&&t<r.validUntil);
   return JSON.stringify([r.id,r.policyRevision,r.validFrom,r.validUntil,...Object.values(query),a.expiresAt,...fields.map(k=>s[k])]);
  }catch{throw Error("IDENTITY_LINK_UNAVAILABLE");}
 }
 return Object.freeze({evaluate});
}
// Request-local wrapper. Each identity resolution rechecks the Access token and link.
// No shared mutable evidence, no conversion of Access subject into Supabase user ID.
function bindIdentity({mode,identity,verifyAccess,link,accessToken,bearer}){
 check(mode==="local-test"&&typeof identity?.resolve==="function"&&typeof verifyAccess==="function"&&typeof link?.evaluate==="function"&&
  typeof accessToken==="string"&&accessToken.length>0&&accessToken.length<=16384&&typeof bearer==="string"&&bearer.length>0&&bearer.length<=16384);
 let pinned;
 async function resolve(token){
  try{
   check(token===bearer);
   const access=await verifyAccess(accessToken),actor=await identity.resolve(token),evidence=await link.evaluate(access,actor);
   const again=await verifyAccess(accessToken);
   check(again.accessSubject===access.accessSubject&&again.expiresAt===access.expiresAt);
   const current=await identity.resolve(token);
   check(fields.every(k=>actor[k]===current[k]));
   const confirmed=await link.evaluate(again,current);
   check(confirmed===evidence&&(pinned===undefined||pinned===confirmed));
   pinned=confirmed;return current;
  }catch{throw Error("IDENTITY_LINK_UNAVAILABLE");}
 }
 async function revalidate(token,previous){
  const current=await resolve(token);check(previous&&fields.every(k=>previous[k]===current[k]));return current;
 }
 return Object.freeze({resolve,revalidate});
}
module.exports={createIdentityLink,bindIdentity};
