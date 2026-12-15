"use strict";
// Explicit fixture records, never synthesized by the lookup callback.
const {randomUUID}=require("node:crypto");
const {createAuthorityContract}=require("../../tools/content-review/institutional-identity/authority.cjs");
const authorityId="00000000-0000-4000-8000-000000000707",policyRevision="7".repeat(40);
function registry(now=Date.now){
 const t=now(),authority={id:authorityId,kind:"rehearsal-only",policyRevision,active:true,revokedAt:null,validFrom:t-1000,validUntil:t+300000};
 const grants=[];
 let lookups=0;
 const fields=["userId","sessionId","role","head","action","page","proposal","mandate"];
 const contract=createAuthorityContract({mode:"local-test",authorityId,policyRevision,now,readAuthorization:async scope=>{
  lookups++;
  return {authority,grants:grants.filter(g=>fields.every(k=>g.scope[k]===scope[k]))};
 }});
 // Test setup only. This is not an institutional grant-issuance function.
 function seed(actor,scope){
  const g={id:randomUUID(),authorityId,policyRevision,profileRole:actor.role,domainId:actor.domainId,
   createdAt:actor.createdAt,cutoff:actor.cutoff,grantedAt:now(),expiresAt:t+240000,revokedAt:null,scope:{...scope}};
  grants.push(g);return g;
 }
 return {authority,grants,contract,seed,lookups:()=>lookups};
}
module.exports={registry,authorityId,policyRevision};
