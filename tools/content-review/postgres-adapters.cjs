"use strict";
// Explicit server-only query adapters. Never accept SQL, role or schema from request data.
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const DIGEST=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
const paths=require("./expanded-gate.cjs").PATHS;
const valid=(s,re)=>typeof s==="string"&&re.test(s);
const fail=()=>{throw Error("DATABASE_ADAPTER_UNCONFIRMED");};
const queryRequired=q=>{if(typeof q!=="function")throw Error("Explicit segregated query required");};
async function one(query,sql,params){try{const r=await query(sql,params);if(!Array.isArray(r?.rows)||r.rows.length!==1)fail();return r.rows[0];}catch{fail();}}
async function boolean(query,sql,params){const row=await one(query,sql,params);if(typeof row.ok!=="boolean")fail();return row.ok;}
function createAuthorizationLookup({query,policy}){
 queryRequired(query);
 if(!policy||!Number.isSafeInteger(policy.maxAgeSeconds)||policy.maxAgeSeconds<60||policy.maxAgeSeconds>86400||!Number.isSafeInteger(policy.inactivitySeconds)||policy.inactivitySeconds<60||policy.inactivitySeconds>policy.maxAgeSeconds||typeof policy.singleSession!=="boolean")throw Error("Explicit bounded session policy required");
 const maxAge=policy.maxAgeSeconds,idle=policy.inactivitySeconds,single=policy.singleSession;
 return async ({userId,sessionId})=>{
  if(!valid(userId,UUID)||!valid(sessionId,UUID))fail();
  const r=await one(query,'select lcm_content_auth.check_session($1::uuid,$2::uuid,$3::integer,$4::integer,$5::boolean) as ok',[userId,sessionId,maxAge,idle,single]);
  if(r.ok!==true)return null;
  return Object.freeze({userId,sessionId,role:"administrator",aal:"aal2",active:true,sessionValid:true});
 };
}
function common(x){if(!x||!valid(x.digest,DIGEST)||!valid(x.actorId,UUID)||!valid(x.sessionId,UUID)||!valid(x.baseSha,SHA))fail();}
function pathCheck(x){if(typeof x.path!=="string"||!Object.hasOwn(paths,x.path))fail();}
function createIntentJournal({query}){
 queryRequired(query);
 return Object.freeze({
  reserve:async x=>{common(x);pathCheck(x);return boolean(query,"select lcm_content_reservation.reserve_intent($1,$2::uuid,$3::uuid,$4,$5) as ok",[x.digest,x.actorId,x.sessionId,x.baseSha,x.path]);},
  record:async x=>{if(!valid(x?.digest,DIGEST)||!["rehearsed","inspection_required"].includes(x.state)||(x.state==="rehearsed"?!valid(x.manifestDigest,DIGEST):x.manifestDigest!=null))fail();return boolean(query,"select lcm_expanded_intent.record($1,$2,$3) as ok",[x.digest,x.state,x.manifestDigest??null]);}
 });
}
const states=new Set(["before_tree","after_tree","before_commit","after_commit","before_ref","after_ref","before_pr","after_pr","completed","reconciliation_required_tree","reconciliation_required_commit","reconciliation_required_ref","reconciliation_required_pr","reconciliation_required_complete"]);
function executionRecord(query,sql,namespace,x){
 if(!valid(x?.digest,DIGEST)||!states.has(x.state)||(x.treeSha!=null&&!valid(x.treeSha,SHA))||(x.commitSha!=null&&!valid(x.commitSha,SHA))||(x.ref!=null&&x.ref!=="refs/heads/"+namespace+"/"+x.digest)||(x.prNumber!=null&&(!Number.isSafeInteger(x.prNumber)||x.prNumber<1)))fail();
 return boolean(query,sql,[x.digest,x.state,x.treeSha??null,x.commitSha??null,x.ref??null,x.prNumber??null]);
}
function createExpandedJournal({query}){
 queryRequired(query);
 return Object.freeze({
  reserve:async x=>{common(x);pathCheck(x);if(x.branch!=="expanded-review/"+x.digest||!valid(x.manifestDigest,DIGEST))fail();return boolean(query,"select lcm_content_reservation.reserve_editorial($1,$2::uuid,$3::uuid,$4,$5,$6,$7) as ok",[x.digest,x.actorId,x.sessionId,x.baseSha,x.path,x.branch,x.manifestDigest]);},
  record:async x=>executionRecord(query,"select lcm_expanded_execution.record($1,$2,$3,$4,$5,$6::bigint) as ok","expanded-review",x)
 });
}
function createAdmissionJournal({query}){
 queryRequired(query);
 return Object.freeze({
  reserve:async x=>{common(x);if(x.branch!=="ic-admission/"+x.digest||!valid(x.studentDigest,DIGEST)||!x.evidence||x.evidence.studentDigest!==x.studentDigest||!x.fileDigests||Object.keys(x.fileDigests).length!==2||!["data_ic.json","data_researchers.json"].every(k=>valid(x.fileDigests[k],DIGEST)))fail();const evidence=JSON.stringify(x.evidence);if(Buffer.byteLength(evidence)>65536)fail();return boolean(query,"select lcm_content_reservation.reserve_admission($1,$2::uuid,$3::uuid,$4,$5,$6,$7::jsonb,$8::jsonb) as ok",[x.digest,x.actorId,x.sessionId,x.baseSha,x.branch,x.studentDigest,evidence,JSON.stringify(x.fileDigests)]);},
  record:async x=>executionRecord(query,"select lcm_ic_admission_execution.record($1,$2,$3,$4,$5,$6::bigint) as ok","ic-admission",x)
 });
}
module.exports={createAuthorizationLookup,createIntentJournal,createExpandedJournal,createAdmissionJournal};
