"use strict";
// Candidate identity contract, NOT an authorization or JWT verifier.
// Trusted providers must be implemented and audited before any hosted use.
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const int=x=>Number.isSafeInteger(x);
const check=ok=>{if(!ok)throw Error("IDENTITY_UNAVAILABLE");};
const roles=["administrator","researcher","coordinator"];
function createIdentityContract({mode,verifyToken,readCurrent,now=Date.now,policy}){
 check(mode==="local-test"&&[verifyToken,readCurrent,now].every(f=>typeof f==="function"));
 check(policy&&int(policy.maxAgeSeconds)&&policy.maxAgeSeconds>=60&&policy.maxAgeSeconds<=86400&&
  int(policy.idleSeconds)&&policy.idleSeconds>=60&&policy.idleSeconds<=policy.maxAgeSeconds&&typeof policy.singleSession==="boolean");
 const maxAge=policy.maxAgeSeconds*1000,idle=policy.idleSeconds*1000,single=policy.singleSession;
 async function resolve(bearer){
  try{
   check(typeof bearer==="string"&&bearer.length>0&&bearer.length<=16384);
   // Provider verifies signature, algorithm, issuer, audience, expiry, nbf and project binding.
   const token=await verifyToken(bearer);
   check(token&&uuid(token.userId)&&uuid(token.sessionId)&&token.aal==="aal2"&&int(token.expiresAt));
   const {userId,sessionId,expiresAt}=token;
   const r=await readCurrent({userId,sessionId}); // one authoritative snapshot, never client metadata
   const t=now();
   check(int(t)&&expiresAt>t&&r&&r.userId===userId&&r.sessionId===sessionId&&r.active===true&&
    roles.includes(r.role)&&r.aal==="aal2"&&r.deleted===false&&r.anonymous===false&&
    (r.bannedUntil===null||int(r.bannedUntil)&&r.bannedUntil<=t));
   check((r.domainId===null||[1,2,3].includes(r.domainId))&&(r.role!=="coordinator"||r.domainId!==null));
   // cutoff null represents the DB's explicit negative infinity; absence is invalid.
   check(int(r.createdAt)&&r.createdAt<=t&&r.createdAt>t-maxAge&&
    (r.cutoff===null||int(r.cutoff)&&r.createdAt>r.cutoff)&&
    (r.notAfter===null||int(r.notAfter)&&r.notAfter>t)&&int(r.sessionCount)&&r.sessionCount>=1&&(!single||r.sessionCount===1));
   const last=r.refreshedAt===null?r.createdAt:r.refreshedAt;
   check(int(last)&&last>=r.createdAt&&last<=t&&last>t-idle);
   return Object.freeze({userId,sessionId,role:r.role,domainId:r.domainId,aal:"aal2",cutoff:r.cutoff,createdAt:r.createdAt,
    eligibleFor:Object.freeze([r.role==="administrator"?"author":"reviewer"]),authorization:"not_evaluated"});
  }catch{throw Error("IDENTITY_UNAVAILABLE");}
 }
 async function revalidate(bearer,previous){
  const next=await resolve(bearer);
  check(previous&&["userId","sessionId","role","domainId","aal","cutoff","createdAt"].every(k=>previous[k]===next[k]));
  return next;
 }
 return Object.freeze({resolve,revalidate});
}
module.exports={createIdentityContract};
