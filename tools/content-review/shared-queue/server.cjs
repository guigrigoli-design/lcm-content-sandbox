"use strict";
// Read-only local adapter, not a public transport. Context is supplied by createSharedQueue.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const check=ok=>{if(!ok)throw Error("QUEUE_UNAVAILABLE");};
function createPgQueueLoader(server,pool){
 check(server?.mode==="local-test"&&server.repository===repository&&repository==="guigrigoli-design/lcm-content-sandbox");
 return async ctx=>{
  let c;
  try{
   check(ctx&&Object.keys(ctx).sort().join(",")==="aal,head,role,sessionId,userId"&&
    ctx.aal==="aal2"&&["author","reviewer"].includes(ctx.role)&&uuid(ctx.userId)&&uuid(ctx.sessionId)&&
    typeof ctx.head==="string"&&/^[a-f0-9]{40}$/.test(ctx.head));
   c=await pool.connect();
   await c.query("begin read only");
   await c.query("set local lock_timeout='2s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'");
   const who=await c.query(`select current_database()='lcm_local_increment' and session_user='lcm_queue_login'
    and current_user=session_user and inet_server_port()=5432 and current_setting('transaction_read_only')='on'
    and not exists(select from pg_auth_members where member=current_user::regrole)
    and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
    as ok from pg_roles where rolname=current_user`);
   check(who.rows.length===1&&who.rows[0].ok===true);
   const {rows}=await c.query("select lcm_review_queue.scoped_queue($1,$2,$3,$4) as value",[ctx.userId,ctx.sessionId,ctx.role,ctx.head]);
   check(rows.length===1&&rows[0].value?.head===ctx.head&&Array.isArray(rows[0].value.rows)&&rows[0].value.rows.length<=500);
   const value=rows[0].value;
   await c.query("rollback");await c.release();c=null;
   return value;
  }catch{if(c)await c.release(true);throw Error("QUEUE_UNAVAILABLE");}
 };
}
module.exports={createPgQueueLoader};
