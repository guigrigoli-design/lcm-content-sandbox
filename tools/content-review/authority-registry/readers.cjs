"use strict";
// Trusted server-side query providers, separately privileged.
// No pooled hosted connection, role switching or grant issuance here.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const check=x=>{if(!x)throw Error("REGISTRY_UNAVAILABLE");};
function createRegistryReaders({mode,authorityId,queryLinks,queryGrants}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&uuid(authorityId)&&
  typeof queryLinks==="function"&&typeof queryGrants==="function"&&queryLinks!==queryGrants);
 async function result(query,sql,params){
  const r=await query(sql,params);
  check(Array.isArray(r?.rows)&&r.rows.length===1&&exact(r.rows[0],"value"));
  return structuredClone(r.rows[0].value);
 }
 async function readLinks(q){
  try{
   check(exact(q,"accessAudience,accessIssuer,accessSubject,authIssuer,userId")&&
    q.accessIssuer==="https://lcm-access-synthetic.invalid"&&q.accessAudience==="a".repeat(64)&&
    q.authIssuer==="https://lcm-synthetic.invalid/auth/v1"&&uuid(q.accessSubject)&&uuid(q.userId));
   return await result(queryLinks,"select lcm_identity_registry.read_links($1::uuid,$2::uuid) as value",[q.accessSubject,q.userId]);
  }catch{throw Error("REGISTRY_UNAVAILABLE");}
 }
 async function readAuthorization(s){
  try{
   check(exact(s,"action,head,mandate,page,proposal,role,sessionId,userId")&&uuid(s.userId)&&uuid(s.sessionId)&&
    typeof s.head==="string"&&/^[0-9a-f]{40}$/.test(s.head)&&["author","reviewer"].includes(s.role)&&
    ["list","open","status","save","write","read"].includes(s.action)&&["mine","received"].includes(s.page)&&
    (s.proposal===null||uuid(s.proposal))&&(s.mandate===null||uuid(s.mandate)));
   return await result(queryGrants,"select lcm_identity_registry.read_grant($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text,$7::text,$8::uuid,$9::uuid) as value",
    [authorityId,s.userId,s.sessionId,s.role,s.head,s.action,s.page,s.proposal,s.mandate]);
  }catch{throw Error("REGISTRY_UNAVAILABLE");}
 }
 return Object.freeze({readLinks,readAuthorization});
}
module.exports={createRegistryReaders};
