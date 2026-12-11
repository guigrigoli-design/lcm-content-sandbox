/* Connected observation and human decision controller. Never submits or merges. */
(function(factory){if(typeof module!=="undefined"&&module.exports)module.exports=factory();else globalThis.LCMObservation=factory();})(function(){
 "use strict";
 const DIGEST=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const statuses=new Set(["MATCHING_DRAFT_PR","MATCHING_REF_NO_VISIBLE_PR","NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT","CONFLICTING_REF","CONFLICTING_PR","CONFLICT_OR_REMOVED_REF","AMBIGUOUS_PRS","PR_CHANGED_REQUIRES_REVIEW","UNCONFIRMED","OBSERVATION_CHANGED"]);
 const terminal=new Set(["completed","reconciliation_required_tree","reconciliation_required_commit","reconciliation_required_ref","reconciliation_required_pr","reconciliation_required_complete"]);
 const decisions=new Set(["hold","escalate","refer_for_review"]),reasons=new Set(["ambiguous_effect","verified_draft","base_drift","security_concern","investigation_required"]);
 const fail=c=>{throw Error(c);};
 const valid=(s,re)=>typeof s==="string"&&re.test(s);
 const kinds={editorial:"expanded",admission:"ic-admission"};
 const operations={editorial:["reconcile","previewDecision","decide"],admission:["reconcileAdmission","previewAdmissionDecision","decideAdmission"]};
 function createObservation({client,uuid=()=>globalThis.crypto.randomUUID()}){
  if(typeof client?.invoke!=="function"||typeof uuid!=="function")fail("INVALID_DEPENDENCIES");
  let evidence=null,epoch=0,busy=false;
  const invalidate=()=>{evidence=null;epoch++;};
  function check(kind,digest){if(!Object.hasOwn(kinds,kind)||!valid(digest,DIGEST))fail("INVALID_REQUEST");}
  function fields(x){
   if(!terminal.has(x.state)||!Number.isSafeInteger(x.seq)||x.seq<0||typeof x.baseDrift!=="boolean"||(x.commitSha!=null&&!valid(x.commitSha,SHA))||(x.treeSha!=null&&!valid(x.treeSha,SHA))||(x.prNumber!=null&&(!Number.isSafeInteger(x.prNumber)||x.prNumber<1)))fail("UNCONFIRMED_EVIDENCE");
   if(x.status==="MATCHING_DRAFT_PR"&&(!x.commitSha||!x.treeSha||!x.prNumber))fail("UNCONFIRMED_EVIDENCE");
   return {digest:x.digest,state:x.state,seq:x.seq,status:x.status,baseDrift:x.baseDrift,commitSha:x.commitSha??null,treeSha:x.treeSha??null,prNumber:x.prNumber??null};
  }
  async function observe(kind,digest){
   check(kind,digest);if(busy)fail("REQUEST_IN_PROGRESS");invalidate();const version=epoch;busy=true;
   try{
    const r=await client.invoke(operations[kind][0],{digest});
    if(version!==epoch)fail("SESSION_CHANGED");
    if(!r||r.kind!==kinds[kind]+"-reconciliation-report"||r.digest!==digest||!statuses.has(r.status)||r.requiresHumanReview!==true||r.mayRetry!==false)fail("INVALID_REPORT");
    if(["UNCONFIRMED","OBSERVATION_CHANGED"].includes(r.status)||!terminal.has(r.state))return {report:r,canDecide:false};
    const canonical=fields(r),e=await client.invoke(operations[kind][1],{digest});
    if(version!==epoch)fail("SESSION_CHANGED");
    if(!e||!valid(e.evidenceHash,DIGEST)||JSON.stringify(fields(e))!==JSON.stringify(canonical))fail("STALE_EVIDENCE");
    evidence={kind,digest,hash:e.evidenceHash,canonical,version};
    return {report:r,canDecide:true,canRefer:r.status==="MATCHING_DRAFT_PR"&&!r.baseDrift,evidenceHash:e.evidenceHash};
   }finally{busy=false;}
  }
  async function decide({kind,digest,decision,reasonCode,approvedEvidenceHash}){
   check(kind,digest);if(busy)fail("REQUEST_IN_PROGRESS");const e=evidence;
   if(!e||e.kind!==kind||e.digest!==digest||e.hash!==approvedEvidenceHash||!decisions.has(decision)||!reasons.has(reasonCode))fail("PREVIEW_REQUIRED");
   if(decision==="refer_for_review"&&(e.canonical.status!=="MATCHING_DRAFT_PR"||e.canonical.baseDrift||reasonCode!=="verified_draft"))fail("INVALID_DECISION");
   const decisionId=uuid();if(!valid(decisionId,UUID))fail("INVALID_DECISION_ID");
   invalidate();const version=epoch;busy=true;
   try{
    const x=await client.invoke(operations[kind][2],{digest,decisionId,decision,reasonCode,approvedEvidenceHash});
    if(version!==epoch)fail("SESSION_CHANGED");
    if(!x||x.kind!==kinds[kind]+"-human-decision-recorded"||x.digest!==digest||x.decisionId!==decisionId||x.decision!==decision||x.requiresSeparateReview!==true||x.mayRetry!==false)fail("DECISION_UNCONFIRMED");
    return x;
   }finally{busy=false;}
  }
  return Object.freeze({observe,decide,invalidate});
 }
 return Object.freeze({createObservation});
});
