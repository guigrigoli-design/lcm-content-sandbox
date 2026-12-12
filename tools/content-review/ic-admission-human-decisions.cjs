"use strict";
const {createHash}=require("node:crypto");
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const statuses=new Set(["MATCHING_DRAFT_PR","MATCHING_REF_NO_VISIBLE_PR","NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT","CONFLICTING_REF","CONFLICTING_PR","CONFLICT_OR_REMOVED_REF","AMBIGUOUS_PRS","PR_CHANGED_REQUIRES_REVIEW"]);
const terminal=new Set(["completed","reconciliation_required_tree","reconciliation_required_commit","reconciliation_required_ref","reconciliation_required_pr","reconciliation_required_complete"]);
const decisions=new Set(["hold","escalate","refer_for_review"]),reasons=new Set(["ambiguous_effect","verified_draft","base_drift","security_concern","investigation_required"]);
function actor(a){if(!a||a.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))throw Error("FORBIDDEN");return a;}
function evidence(r,digest){
 if(!r||r.kind!=="ic-admission-reconciliation-report"||r.digest!==digest||!statuses.has(r.status)||!terminal.has(r.state)||!Number.isSafeInteger(r.seq)||r.seq<0||typeof r.baseDrift!=="boolean"||r.requiresHumanReview!==true||r.mayRetry!==false)throw Error("UNCONFIRMED_EVIDENCE");
 if((r.commitSha!=null&&!SHA.test(r.commitSha))||(r.treeSha!=null&&!SHA.test(r.treeSha))||(r.prNumber!=null&&(!Number.isSafeInteger(r.prNumber)||r.prNumber<1)))throw Error("UNCONFIRMED_EVIDENCE");
 if(r.status==="MATCHING_DRAFT_PR"&&(!r.commitSha||!r.treeSha||!r.prNumber))throw Error("UNCONFIRMED_EVIDENCE");
 const canonical={digest,state:r.state,seq:r.seq,status:r.status,baseDrift:r.baseDrift,commitSha:r.commitSha??null,treeSha:r.treeSha??null,prNumber:r.prNumber??null};
 return {...canonical,evidenceHash:createHash("sha256").update(JSON.stringify(canonical)).digest("hex")};
}
function createHumanDecisionService({verifySession,reconcile,recordDecision}){
 if(![verifySession,reconcile,recordDecision].every(x=>typeof x==="function"))throw Error("Trusted dependencies required");
 return Object.freeze({
  async preview({bearer,digest}){
   if(typeof bearer!=="string"||!bearer||bearer.length>16384||typeof digest!=="string"||!DIGEST.test(digest))throw Error("INVALID_REQUEST");
   const who=actor(await verifySession(bearer)),e=evidence(await reconcile({bearer,digest}),digest),again=actor(await verifySession(bearer));
   if(who.userId!==again.userId||who.sessionId!==again.sessionId)throw Error("FORBIDDEN");
   return Object.freeze(e);
  },
  async decide({bearer,digest,decisionId,decision,reasonCode,approvedEvidenceHash}){
   if(typeof bearer!=="string"||!bearer||bearer.length>16384||typeof digest!=="string"||!DIGEST.test(digest)||typeof decisionId!=="string"||!UUID.test(decisionId)||!decisions.has(decision)||!reasons.has(reasonCode)||typeof approvedEvidenceHash!=="string"||!DIGEST.test(approvedEvidenceHash))throw Error("INVALID_REQUEST");
   const who=actor(await verifySession(bearer)),e=evidence(await reconcile({bearer,digest}),digest);
   if(e.evidenceHash!==approvedEvidenceHash)throw Error("STALE_EVIDENCE");
   if(decision==="refer_for_review"&&(e.status!=="MATCHING_DRAFT_PR"||reasonCode!=="verified_draft"||e.baseDrift))throw Error("INVALID_DECISION");
   const again=actor(await verifySession(bearer));
   if(who.userId!==again.userId||who.sessionId!==again.sessionId)throw Error("FORBIDDEN");
   let ok;try{ok=await recordDecision({decisionId,digest,seq:e.seq,actorId:who.userId,sessionId:who.sessionId,decision,reasonCode,evidenceStatus:e.status,evidenceHash:e.evidenceHash,baseDrift:e.baseDrift,commitSha:e.commitSha,treeSha:e.treeSha,prNumber:e.prNumber});}catch{throw Error("DECISION_UNCONFIRMED");}
   if(ok!==true)throw Error("DECISION_UNCONFIRMED");
   return Object.freeze({kind:"ic-admission-human-decision-recorded",decisionId,digest,decision,requiresSeparateReview:true,mayRetry:false});
  }
 });
}
function createDecisionRecorder({query}){
 if(typeof query!=="function")throw Error("Trusted query required");
 return async x=>{
  const r=await query("select lcm_ic_admission_execution.record_human_decision($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) as ok",[x.decisionId,x.digest,x.seq,x.actorId,x.sessionId,x.decision,x.reasonCode,x.evidenceStatus,x.evidenceHash,x.baseDrift,x.commitSha,x.treeSha,x.prNumber]);
  if(!Array.isArray(r?.rows)||r.rows.length!==1||typeof r.rows[0]?.ok!=="boolean")throw Error("Unconfirmed decision");
  return r.rows[0].ok;
 };
}
module.exports={createHumanDecisionService,createDecisionRecorder};
