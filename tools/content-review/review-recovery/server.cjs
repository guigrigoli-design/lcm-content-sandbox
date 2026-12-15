"use strict";
// Recovery has a separate database identity and never opens a write transaction.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const attemptId=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const allowed={approve:["verified_content"],reject:["invalid_content","policy_conflict"],return:["changes_required","missing_evidence"]};
function check(ok){if(!ok)throw Error("RECOVERY_UNAVAILABLE");}
const exact=(x,names)=>x&&Object.keys(x).sort().join(",")===names;
function createRecovery(server,pool){
 check(server?.mode==="local-test"&&server.repository===repository&&repository==="guigrigoli-design/lcm-content-sandbox");
 async function context(bearer){
  const actor=await server.verifySession(bearer);
  const head=await server.readHead(repository);
  check(actor.aal==="aal2"&&uuid(actor.userId)&&uuid(actor.sessionId)&&typeof head==="string"&&/^[a-f0-9]{40}$/.test(head));
  return [actor.userId,actor.sessionId,head];
 }
 async function recover(request){
  let c;
  try{
   check(exact(request,"attempt,bearer,id,mandate"));
   const {id,mandate,bearer,attempt}=request;
   check(uuid(id)&&uuid(mandate)&&attemptId(attempt)&&typeof bearer==="string"&&bearer.length>0);
   const actor=await context(bearer);
   c=await pool.connect();
   await c.query("begin read only");
   await c.query("set local lock_timeout='2s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'");
   const who=await c.query(`select current_database()='lcm_local_increment' and session_user='lcm_receipt_login'
    and current_user=session_user and inet_server_port()=5432 and current_setting('transaction_read_only')='on'
    and not exists(select from pg_auth_members where member=current_user::regrole)
    and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
    as ok from pg_roles where rolname=current_user`);
   check(who.rows.length===1&&who.rows[0].ok===true);
   const result=await c.query("select lcm_review_queue.recover_receipt($1,$2,$3,$4,$5,$6) as value",[id,mandate,...actor,attempt]);
   check(result.rows.length===1);
   const r=result.rows[0].value;
   await c.query("rollback");
   await c.release();c=null;
   const after=await context(bearer);
   check(after.every((v,i)=>v===actor[i]));
   if(exact(r,"state")&&["not_visible","unmatched"].includes(r.state))return Object.freeze({state:r.state,mayRetry:false});
   check(exact(r,"attempt,decidedAt,decision,decisionId,id,reasonCode,state")&&r.state==="confirmed"&&
     r.id===id&&r.attempt===attempt&&uuid(r.decisionId)&&typeof r.decision==="string"&&
     Object.hasOwn(allowed,r.decision)&&allowed[r.decision].includes(r.reasonCode)&&
     typeof r.decidedAt==="string"&&Number.isFinite(Date.parse(r.decidedAt)));
   return Object.freeze({...r,mayRetry:false});
  }catch{if(c)await c.release(true);throw Error("RECOVERY_UNAVAILABLE");}
 }
 return Object.freeze({recover});
}
module.exports={createRecovery};
