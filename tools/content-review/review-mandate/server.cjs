"use strict";
// Synthetic server only. No HTTP endpoint, authorization to execute or external transport.
const {createHash}=require("node:crypto");
const {validate}=require("../../../js/content-safety.js");
const {repository}=require("../simulation-scope.cjs");
const hash=s=>createHash("sha256").update(s,"utf8").digest("hex");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const codes={approve:["verified_content"],reject:["invalid_content","policy_conflict"],return:["changes_required","missing_evidence"]};
function check(ok){if(!ok)throw Error("REVIEW_UNAVAILABLE");}
const keys=(x,names)=>x&&Object.keys(x).sort().join(",")===names;
const statement="select lcm_review_queue.assess($1,$2,$3,$4,$5,$6,$7,$8) as value";
const attemptId=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
function createReviewService(server,pool){return build(server,pool,false);}
function createTrackedReviewService(server,pool){return build(server,pool,true);}
function build(server,pool,tracked){
 const sql=tracked?"select lcm_review_queue.assess_recorded($1,$2,$3,$4,$5,$6,$7,$8,$9) as value":statement;
 check(server?.mode==="local-test"&&server.repository===repository&&repository==="guigrigoli-design/lcm-content-sandbox");
 async function identity(bearer){
  const actor=await server.verifySession(bearer);
  const head=await server.readHead(repository);
  check(uuid(actor.userId)&&uuid(actor.sessionId)&&actor.aal==="aal2"&&typeof head==="string"&&/^[a-f0-9]{40}$/.test(head));
  return [actor.userId,actor.sessionId,head];
 }
 async function run(input,decide){
  let c,committing=false;
  try{
   check(keys(input,decide?(tracked?"attempt,":"")+"bearer,binding,decision,id,mandate,reasonCode":"bearer,id,mandate"));
   const {id,mandate,bearer,binding,decision,reasonCode,attempt}=input;
   if(tracked&&decide)check(attemptId(attempt));
   check(uuid(id)&&uuid(mandate)&&typeof bearer==="string"&&bearer.length>0);
   if(decide)check(typeof decision==="string"&&Object.hasOwn(codes,decision)&&codes[decision].includes(reasonCode)&&
      typeof binding==="string"&&/^[a-f0-9]{64}$/.test(binding));
   const actor=await identity(bearer);
   const params=[id,mandate,...actor];
   c=await pool.connect();
   await c.query("begin");
   await c.query("set local lock_timeout='2s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'");
   const {rows}=await c.query(`select current_database()='lcm_local_increment' and session_user='lcm_assessment_login'
    and current_user=session_user and inet_server_port()=5432
    and not exists(select from pg_auth_members where member=current_user::regrole)
    and not (rolinherit or rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
    as ok from pg_roles where rolname=current_user`);
   check(rows.length===1&&rows[0].ok===true);
   const view=(await c.query(sql,[...params,null,null,null,...(tracked?[null]:[])])).rows[0].value;
   check(view.id===id&&view.baseSha===actor[2]&&["data_news.json","data_events.json"].includes(view.path)&&
     typeof view.content==="string"&&Buffer.byteLength(view.content)<=250000&&hash(view.content)===view.contentDigest&&
     typeof view.binding==="string"&&/^[a-f0-9]{64}$/.test(view.binding));
   const content=JSON.parse(view.content);
   check(JSON.stringify(content)===view.content&&validate(view.path==="data_news.json"?"news":"events",content));
   const again=await identity(bearer);
   check(again.every((v,i)=>actor[i]===v));
   if(!decide){
    await c.query("rollback");
    c.release();c=null;
    return {id,path:view.path,version:view.version,baseSha:view.baseSha,content,binding:view.binding};
   }
   check(binding===view.binding);
   const receipt=(await c.query(sql,[...params,binding,decision,reasonCode,...(tracked?[attempt]:[])])).rows[0].value;
   check(receipt.id===id&&uuid(receipt.decisionId)&&receipt.decision===decision&&receipt.reasonCode===reasonCode);
   if(tracked)check(receipt.attempt===attempt);
   committing=true;
   await c.query("commit");
   c.release();c=null;
   return Object.freeze({id,decisionId:receipt.decisionId,decision,reasonCode,...(tracked?{attempt}:{})});
  }catch{
   if(c){if(!committing)await c.query("rollback").catch(()=>{});c.release(true);}
   throw Error(committing?"REVIEW_COMMIT_UNCONFIRMED":"REVIEW_UNAVAILABLE");
  }
 }
 return Object.freeze({inspect:input=>run(input,false),decide:input=>run(input,true)});
}
module.exports={createReviewService,createTrackedReviewService};
