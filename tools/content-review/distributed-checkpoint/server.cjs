"use strict";
// Disposable service adapter. A proof lives in one invocation only and is never returned.
const {randomBytes,createHash}=require("node:crypto");
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const check=x=>{if(!x)throw Error("CHECKPOINT_UNAVAILABLE");};
const codes={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
function createDistributedCheckpoint(server,assessment,receipts){
 check(server?.mode==="local-test"&&server.repository===repository&&repository==="guigrigoli-design/lcm-content-sandbox");
 async function context(bearer){
  check(typeof bearer==="string"&&bearer.length>0&&bearer.length<=16384);
  const a=await server.verifySession(bearer),head=await server.readHead(repository);
  check(uuid(a?.userId)&&uuid(a?.sessionId)&&a.aal==="aal2"&&/^[0-9a-f]{40}$/.test(head));
  return [a.userId,a.sessionId,head];
 }
 const same=(a,b)=>a.every((v,i)=>v===b[i]);
 async function run(pool,role,readOnly,fn){
  let c;
  try{
   c=await pool.connect();await c.query(readOnly?"begin read only":"begin");
   await c.query("set local lock_timeout='2s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'");
   const q=await c.query("select current_database()='lcm_local_increment' and session_user=$1 and current_user=session_user and inet_server_port()=5432 and not exists(select from pg_auth_members where member=current_user::regrole) and not (rolinherit or rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication) as ok from pg_roles where rolname=current_user",[role]);
   check(q.rows.length===1&&q.rows[0].ok===true);
   const result=await fn(c);
   await c.query(readOnly?"rollback":"commit");await c.release();c=null;return result;
  }catch{if(c){await c.query("rollback").catch(()=>{});await c.release(true);}throw Error("CHECKPOINT_UNAVAILABLE");}
 }
 const invoke=async(c,name,args)=>(await c.query("select lcm_review_queue."+name+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as value",args)).rows[0].value;
 async function prepare(input,op){
  const names={view:"bearer,id,mandate",reserve:"attempt,bearer,binding,id,mandate",decide:"attempt,bearer,decision,id,mandate,reasonCode",status:"bearer,id,mandate"};
  check(exact(input,names[op])&&uuid(input.id)&&uuid(input.mandate));
  if(op==="reserve"||op==="decide")check(attempt(input.attempt));
  if(op==="reserve")check(typeof input.binding==="string"&&/^[0-9a-f]{64}$/.test(input.binding));
  if(op==="decide")check(typeof input.decision==="string"&&Object.hasOwn(codes,input.decision)&&codes[input.decision].includes(input.reasonCode));
  const a=await context(input.bearer);return {a,args:[input.id,input.mandate,...a]};
 }
 async function normal(input,op){
  try{
   const {a,args}=await prepare(input,op),isRead=op==="status";
   const value=await run(isRead?receipts:assessment,isRead?"lcm_receipt_login":"lcm_assessment_login",isRead,async c=>{
    const value=await invoke(c,{view:"distributed_view",reserve:"reserve_distributed",status:"distributed_status"}[op],
      op==="reserve"?[...args,input.binding,input.attempt]:args);
    check(same(a,await context(input.bearer)));return value;
   });
   check(same(a,await context(input.bearer)));
   if(op==="reserve"){check(value===true);return {saved:true};}
   if(op==="status"){
    check(value?.mayRetry===false&&((exact(value,"mayRetry,state")&&value.state==="not_observed")||
     (exact(value,"attempt,mayRetry,state")&&attempt(value.attempt)&&["reserved","claimed","recorded"].includes(value.state))));
   }
   if(op==="view"){
    check(value?.id===input.id&&value.baseSha===a[2]&&["data_news.json","data_events.json"].includes(value.path)&&
     typeof value.content==="string"&&Buffer.byteLength(value.content)<=250000&&createHash("sha256").update(value.content).digest("hex")===value.contentDigest&&
     typeof value.binding==="string"&&/^[0-9a-f]{64}$/.test(value.binding));
    const content=JSON.parse(value.content);check(require("../../../js/content-safety.js").validate(value.path==="data_news.json"?"news":"events",content));
    return {id:input.id,version:value.version,content,binding:value.binding};
   }
   return value;
  }catch{throw Error("CHECKPOINT_UNAVAILABLE");}
 }
 async function decide(input){
  let claiming=false;
  try{
   const {a,args}=await prepare(input,"decide"),proof=randomBytes(32).toString("hex"),hash=createHash("sha256").update(proof).digest("hex");
   // Commit the claim before dispatch. No retry or reuse of proof, even if acknowledgement is lost.
   claiming=true;
   await run(assessment,"lcm_assessment_login",false,async c=>{
    check(await invoke(c,"claim_distributed",[...args,input.attempt,hash,input.decision,input.reasonCode])===true);
    check(same(a,await context(input.bearer)));
   });
   check(same(a,await context(input.bearer)));
   const value=await run(assessment,"lcm_assessment_login",false,async c=>{
    const r=await invoke(c,"record_distributed",[...args,input.attempt,proof]);
    check(exact(r,"attempt,decision,decisionId,id,reasonCode")&&r.id===input.id&&r.attempt===input.attempt&&
     uuid(r.decisionId)&&r.decision===input.decision&&r.reasonCode===input.reasonCode);
    check(same(a,await context(input.bearer)));return r;
   });
   check(same(a,await context(input.bearer)));return value;
  }catch{throw Error(claiming?"CHECKPOINT_WRITE_UNCONFIRMED":"CHECKPOINT_UNAVAILABLE");}
 }
 return Object.freeze({view:x=>normal(x,"view"),reserve:x=>normal(x,"reserve"),status:x=>normal(x,"status"),decide});
}
module.exports={createDistributedCheckpoint};
