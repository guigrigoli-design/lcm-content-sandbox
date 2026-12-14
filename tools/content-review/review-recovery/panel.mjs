// Pure adapter for a future administrative screen. No storage, network, session or DOM access.
// The caller keeps one checkpoint per proposal/mandate, before dispatch, and supplies trusted transports.
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const attemptId=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const reasons={approve:["verified_content"],reject:["invalid_content","policy_conflict"],return:["changes_required","missing_evidence"]};
function check(ok){if(!ok)throw Error("INVALID_REVIEW_STATE");}
const valid=(decision,reason)=>typeof decision==="string"&&Object.hasOwn(reasons,decision)&&reasons[decision].includes(reason);
export function createDecisionFlow({id,mandate,previous=null,save,write,read}){
 check(uuid(id)&&uuid(mandate)&&[save,write,read].every(x=>typeof x==="function"));
 if(previous!==null)check(Object.keys(previous).sort().join(",")==="attempt,id,mandate"&&
    previous.id===id&&previous.mandate===mandate&&attemptId(previous.attempt));
 let attempt=previous?.attempt;
 let state=attempt?"unconfirmed":"ready",receipt;
 function snapshot(){
  return Object.freeze({state,canSubmit:state==="ready",canCheck:["unconfirmed","not_visible","unmatched","unavailable"].includes(state),
   ...(receipt?{receipt}:{})});
 }
 function accept(r){
  check(r.id===id&&r.attempt===attempt&&uuid(r.decisionId)&&valid(r.decision,r.reasonCode));
  receipt=Object.freeze({id,attempt,decisionId:r.decisionId,decision:r.decision,reasonCode:r.reasonCode});
  state="confirmed";
 }
 async function submit({binding,decision,reasonCode}){
  check(state==="ready"&&valid(decision,reasonCode)&&typeof binding==="string"&&/^[a-f0-9]{64}$/.test(binding));
  attempt=globalThis.crypto.randomUUID();
  state="saving";
  const ref=Object.freeze({id,mandate,attempt});
  try{check(await save(ref)===true);}catch{state="checkpoint_failed";return snapshot();}
  state="sending";
  try{
   const r=await write({...ref,binding,decision,reasonCode});
   check(r.decision===decision&&r.reasonCode===reasonCode);
   accept(r);
  }catch{state="unconfirmed";}
  return snapshot();
 }
 async function consult(){
  check(snapshot().canCheck);
  state="checking";
  try{
   const r=await read({id,mandate,attempt});
   check(r.mayRetry===false);
   if(r.state==="confirmed")accept(r);
   else{check(["not_visible","unmatched"].includes(r.state));state=r.state;}
  }catch{state="unavailable";}
  return snapshot();
 }
 return Object.freeze({snapshot,submit,consult});
}
