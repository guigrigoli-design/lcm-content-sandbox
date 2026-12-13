"use strict";
// Local editorial review decision, never an execution authorization.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util"),{verifyActor}=require("./gate.cjs"),{createReviewQueue}=require("./review-queue.cjs");
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,HASH=/^[a-f0-9]{64}$/;
const valid=(x,r)=>typeof x==="string"&&r.test(x),fail=c=>{throw Error(c);};
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const reasons=Object.freeze({approve:["verified_content"],reject:["invalid_content","policy_conflict"],return:["changes_required","missing_evidence"]});
const decisionOK=(d,r)=>typeof d==="string"&&Object.hasOwn(reasons,d)&&reasons[d].includes(r);
const flags=Object.freeze({syntheticOnly:true,writeEnabled:false,deployEnabled:false,executionEnabled:false,requiresSeparateExecutionAuthorization:true});
const evidenceHash=q=>createHash("sha256").update(["lcm-review-decision-v1",q.id,q.kind,q.draftId,q.version,q.lifecycleRevision,q.baseSha,q.contentDigest,q.reviewerId].join("|")).digest("hex");
function createReviewDecisions(config){
 if(!exact(config,["mode","verifySession","readHead","readSnapshot","query"])||config.mode!=="local-test"||![config.verifySession,config.readHead,config.readSnapshot,config.query].every(x=>typeof x==="function"))fail("LOCAL_ONLY");
 const {verifySession,readHead,query}=config,queue=createReviewQueue(config);
 const auth=async b=>{if(typeof b!=="string"||!b||b.length>16384)fail("FORBIDDEN");return verifyActor(await verifySession(b));};
 const recheck=async(b,a)=>{if(!same(a,await auth(b)))fail("FORBIDDEN");};
 async function db(sql,p){let r;try{r=await query(sql,p);}catch{fail("DECISION_UNCONFIRMED");}const x=r?.rows?.[0]?.result;if(r?.rows?.length!==1||typeof x?.status!=="string")fail("DECISION_UNCONFIRMED");if(x.status==="forbidden")fail("FORBIDDEN");return x;}
 function validated(r,id){
  if(r.status==="not_found")return {status:r.status};
  const keys=["status","id","baseSha","evidenceHash"];
  if(r.status==="decided")keys.push("decisionId","decision","reasonCode","reviewerId","decidedAt");
  if(!["pending","decided"].includes(r.status)||!exact(r,keys)||r.id!==id||!valid(r.baseSha,SHA)||!valid(r.evidenceHash,HASH))fail("DECISION_UNCONFIRMED");
  if(r.status==="decided"&&(!valid(r.decisionId,UUID)||!decisionOK(r.decision,r.reasonCode)||!valid(r.reviewerId,UUID)||typeof r.decidedAt!=="string"||!Number.isFinite(Date.parse(r.decidedAt))))fail("DECISION_UNCONFIRMED");
  return r;
 }
 async function status({bearer,id}={}){
  const a=await auth(bearer);if(!valid(id,UUID))fail("INVALID_REQUEST");
  const r=validated(await db("select lcm_review_queue.decision_status($1::uuid,$2::uuid,$3::uuid) as result",[a.userId,a.sessionId,id]),id);
  const head=await readHead();if(!valid(head,SHA))fail("STALE_BASE");await recheck(bearer,a);
  return {...flags,...r,approvalRecorded:r.status==="decided"&&r.decision==="approve",...(r.baseSha?{stale:r.baseSha!==head}:{})};
 }
 async function preview({bearer,id}={}){
  const a=await auth(bearer);if(!valid(id,UUID))fail("INVALID_REQUEST");
  const q=await queue.inspect({bearer,id});if(q.status==="stale")fail("STALE_BASE");if(q.status!=="found"||q.relationship!=="reviewer"||q.reviewerId!==a.userId||q.readOnly!==true)fail("FORBIDDEN");
  const s=await status({bearer,id});if(s.status!=="pending")return s.status==="decided"?s:fail("FORBIDDEN");
  const h=evidenceHash(q);if(s.evidenceHash!==h||s.baseSha!==q.baseSha)fail("DECISION_UNCONFIRMED");
  await recheck(bearer,a);if(await readHead()!==q.baseSha)fail("STALE_BASE");
  return {...flags,status:"ready",id,baseSha:q.baseSha,evidenceHash:h,kind:q.kind,version:q.version,contentDigest:q.contentDigest,approvalRecorded:false};
 }
 async function decide({bearer,id,decisionId,decision,reasonCode,approvedEvidenceHash}={}){
  const a=await auth(bearer);if(!valid(id,UUID)||!valid(decisionId,UUID)||!valid(approvedEvidenceHash,HASH)||!decisionOK(decision,reasonCode))fail("INVALID_DECISION");
  const p=await preview({bearer,id});if(p.status==="decided")return {...flags,status:"conflict",approvalRecorded:false};if(p.evidenceHash!==approvedEvidenceHash)fail("STALE_EVIDENCE");
  await recheck(bearer,a);if(await readHead()!==p.baseSha)fail("STALE_BASE");
  const r=await db("select lcm_review_queue.record_decision($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7) as result",[a.userId,a.sessionId,id,decisionId,approvedEvidenceHash,decision,reasonCode]);
  await recheck(bearer,a);if(r.status==="conflict")return {...flags,status:"conflict",approvalRecorded:false};
  const m=validated(r,id);if(m.status!=="decided"||m.baseSha!==p.baseSha||m.evidenceHash!==approvedEvidenceHash||m.decisionId!==decisionId||m.decision!==decision||m.reasonCode!==reasonCode||m.reviewerId!==a.userId)fail("DECISION_UNCONFIRMED");
  return {...flags,...m,approvalRecorded:decision==="approve",stale:await readHead()!==m.baseSha};
 }
 return Object.freeze({status,preview,decide});
}
module.exports={createReviewDecisions,evidenceHash};
