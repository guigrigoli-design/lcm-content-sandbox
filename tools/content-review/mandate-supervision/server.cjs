"use strict";
// Local issuer-side read model. No public HTTP routes or commands to modify mandates.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const states=["unassigned","revoked","expired","not_yet_valid","ineligible","expiring","active"];
const editorial=["undecided","decided"],receipts=["recorded","decision_without_receipt","not_observed"];
const check=ok=>{if(!ok)throw Error("SUPERVISION_UNAVAILABLE");};
const keys=(x,s)=>x&&Object.keys(x).sort().join(",")===s;
function projectPage(value,after,limit){
 check(keys(value,"asOf,items,mayRetry,next")&&Number.isSafeInteger(value.asOf)&&value.asOf>=0&&
   value.mayRetry===false&&Array.isArray(value.items)&&value.items.length<=limit);
 let last=after;
 const counts={administrativeAttention:0,reviewInProgress:0,terminal:0,receiptRecorded:0,decisionWithoutReceipt:0};
 const items=value.items.map(r=>{
  check(keys(r,"editorialState,expiresAt,id,kind,mandate,mandateState,receiptState,renewals,version")&&
   uuid(r.id)&&(!last||r.id>last)&&["news","events","unknown"].includes(r.kind)&&
   Number.isSafeInteger(r.version)&&r.version>0&&Number.isSafeInteger(r.renewals)&&r.renewals>=0&&
   states.includes(r.mandateState)&&editorial.includes(r.editorialState)&&receipts.includes(r.receiptState));
  check(r.mandateState==="unassigned"?r.mandate===null&&r.expiresAt===null:
    uuid(r.mandate)&&Number.isSafeInteger(r.expiresAt));
  check(r.editorialState==="decided"?r.receiptState!=="not_observed":r.receiptState==="not_observed");
  last=r.id;
  const category=r.editorialState==="decided"?"terminal":r.mandateState==="active"?"reviewInProgress":"administrativeAttention";
  counts[category]++;
  if(r.receiptState==="recorded")counts.receiptRecorded++;
  if(r.receiptState==="decision_without_receipt")counts.decisionWithoutReceipt++;
  return Object.freeze({...r,category,acknowledgement:"not_assessed"});
 });
 check(value.next===null||(items.length===limit&&value.next===last&&uuid(value.next)));
 return Object.freeze({asOf:value.asOf,items:Object.freeze(items),next:value.next,
  counts:Object.freeze(counts),countsScope:"page",mayRetry:false});
}
function createSupervisionReader(server,pool){
 check(server?.mode==="local-test"&&server.repository===repository&&repository==="guigrigoli-design/lcm-content-sandbox"&&
  typeof server.readHead==="function");
 return async request=>{
  let c;
  try{
   check(keys(request,"after,limit")&&(request.after===null||uuid(request.after))&&
    Number.isInteger(request.limit)&&request.limit>=1&&request.limit<=50);
   const head=await server.readHead(repository);
   check(sha(head));
   c=await pool.connect();
   await c.query("begin read only");
   await c.query("set local lock_timeout='2s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'");
   const who=await c.query(`select current_database()='lcm_local_increment' and session_user='lcm_nomination_login'
    and current_user=session_user and inet_server_port()=5432 and current_setting('transaction_read_only')='on'
    and not exists(select from pg_auth_members where member=current_user::regrole)
    and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
    as ok from pg_roles where rolname=current_user`);
   check(who.rows.length===1&&who.rows[0].ok===true);
   const {rows}=await c.query("select lcm_review_queue.supervision_page($1,$2,$3) as value",[head,request.after,request.limit]);
   check(rows.length===1);
   const result=projectPage(rows[0].value,request.after,request.limit);
   await c.query("rollback");c.release();c=null;
   check(await server.readHead(repository)===head);
   return result;
  }catch{if(c)c.release(true);throw Error("SUPERVISION_UNAVAILABLE");}
 };
}
module.exports={createSupervisionReader};
