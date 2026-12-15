"use strict";
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(x,s)=>x&&Object.keys(x).sort().join(",")===s;
const check=ok=>{if(!ok)throw Error("HISTORY_UNAVAILABLE");};
const date=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
function createMandateHistoryReader(server,pool){
 check(server?.mode==="local-test"&&server.repository===repository&&repository==="guigrigoli-design/lcm-content-sandbox");
 return async id=>{
  let c;
  try{
   check(uuid(id));
   c=await pool.connect();await c.query("begin read only");
   await c.query("set local lock_timeout='2s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'");
   const who=await c.query(`select current_database()='lcm_local_increment' and session_user='lcm_nomination_login'
    and current_user=session_user and inet_server_port()=5432 and current_setting('transaction_read_only')='on'
    and not exists(select from pg_auth_members where member=current_user::regrole)
    and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
    as ok from pg_roles where rolname=current_user`);
   check(who.rows.length===1&&who.rows[0].ok===true);
   const {rows}=await c.query("select lcm_review_queue.mandate_history($1) as value",[id]);
   check(rows.length===1);
   const value=rows[0].value;
   check(exact(value,"items,truncated")&&typeof value.truncated==="boolean"&&Array.isArray(value.items)&&value.items.length<=50);
   const seen=new Set();
   for(const r of value.items){
    check(exact(r,"expiresAt,grantedAt,mandate,revokedAt,state")&&uuid(r.mandate)&&!seen.has(r.mandate)&&
     date(r.expiresAt)&&date(r.grantedAt)&&Date.parse(r.expiresAt)>Date.parse(r.grantedAt)&&
     ["revoked","expired","active"].includes(r.state)&&
     (r.state==="revoked"?date(r.revokedAt):r.revokedAt===null));
    seen.add(r.mandate);
   }
   await c.query("rollback");c.release();c=null;return value;
  }catch{if(c)c.release(true);throw Error("HISTORY_UNAVAILABLE");}
 };
}
module.exports={createMandateHistoryReader};
