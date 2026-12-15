"use strict";
// Only after all individual test pools have been drained. All records synthetic.
const assert=require("node:assert/strict");
const {Pool}=require("pg");
const {order,suspensionBody}=require("../../tools/content-review/integrated-suspension/plan.cjs");
const audit=require("../../docs/03g6p-audit-baseline.json");
const roles=["anon","authenticated","service_role","lcm_preview_login","lcm_preview_reader","lcm_nomination_login","lcm_assessment_login","lcm_receipt_login","lcm_queue_login"];
const passwords={lcm_preview_login:"synthetic-local-reader-only",lcm_nomination_login:"synthetic-nomination-only",lcm_assessment_login:"synthetic-assessment-only",lcm_receipt_login:"synthetic-receipt-only",lcm_queue_login:"synthetic-queue-only"};
const expected={
 lcm_preview_reader:["approved_preview"],
 lcm_nomination_login:["mandate_history","nominate","release_preview","renew_mandate","renewal_status","supervision_page","withdraw"],
 lcm_assessment_login:["claim_distributed","distributed_view","record_distributed","reserve_distributed"],lcm_receipt_login:["distributed_status","recover_receipt"],lcm_queue_login:["scoped_queue"]
};
const schemas=["lcm_admin_drafts","lcm_content_reservation","lcm_review_queue"];
// Restore only the exact grants removed by the three individual suspension
// tests, for the next disposable test. This is not a resumption procedure.
const restoreFixture=`do $gate$ begin
 if current_database()<>'lcm_local_increment' or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'fixture destination unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
grant usage on schema lcm_review_queue to lcm_queue_login;
grant execute on function lcm_review_queue.scoped_queue(uuid,uuid,text,text) to lcm_queue_login;
grant execute on function lcm_review_queue.renew_mandate(uuid,uuid,uuid,text,integer,text),
 lcm_review_queue.renewal_status(uuid,uuid),lcm_review_queue.supervision_page(text,uuid,integer) to lcm_nomination_login;
reset role;`;
module.exports=async function exercise(t,{db,root,transaction,local,database,read,state,original,author,reviewer,head}){
 assert.equal(database,"lcm_local_increment");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGHOST,"127.0.0.1");
 assert.deepEqual(order,[...audit.installationOrder,"distributed-checkpoint"].reverse());
 const body=suspensionBody();
 const query=async(sql,args=[]) => (await db.query(sql,args)).rows;
 const evidence=async()=>{
  const tables=await query("select n.nspname as s,c.relname as t from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=any($1::text[]) and c.relkind='r' order by 1,2",[schemas]);
  const result={};
  for(const {s,t} of tables){
   assert(/^[a-z_]+$/.test(s)&&/^[a-z_]+$/.test(t));
   result[s+"."+t]=(await query(`select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)),'[]'::jsonb) as data from "${s}"."${t}" x`))[0].data;
  }
  return result;
 };
 const access=async()=>{
  const functions=await query(`select r.role,p.proname as name,n.nspname as schema,pg_get_function_identity_arguments(p.oid) as args
   from unnest($1::text[]) r(role) cross join pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname=any($2::text[]) and has_function_privilege(r.role::name,p.oid,'EXECUTE') order by 1,2,3,4`,[roles,schemas]);
  const usage=await query(`select r.role,n.nspname as schema from unnest($1::text[]) r(role) cross join pg_namespace n
   where n.nspname=any($2::text[]) and has_schema_privilege(r.role::name,n.oid,'USAGE') order by 1,2`,[roles,schemas]);
  const create=await query(`select r.role,n.nspname as schema from unnest($1::text[]) r(role) cross join pg_namespace n
   where n.nspname=any($2::text[]) and has_schema_privilege(r.role::name,n.oid,'CREATE')`,[roles,schemas]);
  const direct=await query(`select r.role,n.nspname as schema,c.relname as name from unnest($1::text[]) r(role)
   cross join pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname=any($2::text[]) and c.relkind in ('r','p','v','m','f') and
   (has_any_column_privilege(r.role::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    or has_table_privilege(r.role::name,c.oid,'DELETE,TRUNCATE,TRIGGER'))`,[roles,schemas]);
  const institutionalDirect=await query(`select r.role,n.nspname as schema,c.relname as name from unnest($1::text[]) r(role)
   cross join pg_class c join pg_namespace n on n.oid=c.relnamespace
   where ((n.nspname='public' and c.relname='lcm_profiles') or (n.nspname='auth' and c.relname in ('users','sessions')))
   and (has_any_column_privilege(r.role::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    or has_table_privilege(r.role::name,c.oid,'DELETE,TRUNCATE,TRIGGER'))`,[roles.filter(r=>r.startsWith("lcm_"))]);
  const ownerAuth=await query("select table_name,column_name,privilege_type from information_schema.column_privileges where table_schema='auth' and grantee='lcm_preview_owner' order by 1,2,3");
  const owner=await query("select has_any_column_privilege('lcm_preview_owner','public.lcm_profiles','SELECT') as allowed");
  const policies=await query("select policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename='lcm_profiles' order by policyname");
  const membership=await query(`select r.role,pg_has_role(r.role::name,'lcm_preview_owner','MEMBER') as owner
   from unnest($1::text[]) r(role) order by 1`,[roles]);
  return {functions,usage,create,direct,institutionalDirect,ownerAuth,owner:owner[0].allowed,policies,membership};
 };
 const assertActive=a=>{
  assert.deepEqual(a.create,[]);assert.deepEqual(a.direct,[]);assert.deepEqual(a.institutionalDirect,[]);
  assert(a.membership.every(r=>!r.owner));
  assert.equal(a.owner,true);
  assert(a.policies.some(p=>p.policyname==="lcm_preview_active_participants"));
  assert(a.policies.some(p=>p.policyname==="lcm_pending_review_participants"));
  for(const role of roles){
   assert.deepEqual(a.functions.filter(x=>x.role===role).map(x=>x.name).sort(),expected[role]||[],role);
   assert.deepEqual(a.usage.filter(x=>x.role===role).map(x=>x.schema),expected[role]?["lcm_review_queue"]:[],role);
  }
 };
 const drained=async()=>{
  let active;
  for(let i=0;i<50;i++){
   active=await query("select usename,state from pg_stat_activity where datname=current_database() and usename=any($1::text[])",[Object.keys(passwords)]);
   if(!active.length)return;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.deepEqual(active,[],"operational pools must be drained");
 };
 const probe=async(role,fn)=>{
  const pool=new Pool({...local,database,user:role,password:passwords[role]});
  let c;
  try{
   c=await pool.connect();
   if(role==="lcm_preview_login")await c.query("set role lcm_preview_reader");
   await c.query("begin read only");
   await fn(c);
  }finally{if(c)c.release(true);await pool.end();}
 };
 let prior,before;
 await t.test("03G.6Q restore only fixture grants and verify all seven components are active",async()=>{
  await drained();
  const partial=await access();
  assert(!partial.functions.some(r=>["scoped_queue","renew_mandate","renewal_status","supervision_page"].includes(r.name)));
  await transaction(db,restoreFixture);
  prior=await access();assertActive(prior);
  before=await evidence();
  for(const table of ["lcm_review_queue.distributed_checkpoints","lcm_review_queue.decisions","lcm_review_queue.receipts","lcm_review_queue.mandates","lcm_review_queue.mandate_successions","lcm_review_queue.preview_permissions","lcm_admin_drafts.versions"]){
   assert(before[table]?.length>0,table);
  }
  const {submission_id,prior_id}=before["lcm_review_queue.mandate_successions"][0];
  await probe("lcm_nomination_login",async c=>{
   assert.equal((await c.query("select lcm_review_queue.renewal_status($1,$2) as v",[submission_id,prior_id])).rows[0].v.state,"recorded");
   assert((await c.query("select lcm_review_queue.supervision_page($1,null,10) as v",[head])).rows[0].v.items.length);
   assert((await c.query("select lcm_review_queue.mandate_history($1) as v",[submission_id])).rows[0].v.items.length);
  });
  await probe("lcm_queue_login",async c=>{
   const {rows}=await c.query("select lcm_review_queue.scoped_queue($1,$2,'reviewer',$3) as v",[reviewer.userId,reviewer.sessionId,head]);
   assert.equal(rows[0].v.head,head);assert(Array.isArray(rows[0].v.rows));
  });
  assert.equal((await read()).version,1);
  await drained();
 });
 await t.test("03G.6Q wrong database, missing marker and concurrent installer fail closed",async()=>{
  await assert.rejects(transaction(root,body),/destination/);
  await assert.rejects(transaction(db,body,false),/destination/);
  // Advisory locks are per database; use a separate connection to the target.
  const other=new Pool({...local,database,user:"postgres",password:"disposable_ci_only"});
  const lock=await other.connect();
  try{
   await lock.query("begin; select pg_advisory_xact_lock(306,614)");
   await assert.rejects(transaction(db,body),/destination/);
  }finally{await lock.query("rollback");lock.release();await other.end();}
  assert.deepEqual(await access(),prior);assert.deepEqual(await evidence(),before);
 });
 await t.test("03G.6Q interruption at every component boundary rolls back the entire prefix",async()=>{
  const {readFileSync}=require("node:fs"),{join}=require("node:path");
  const pieces=order.map(name=>readFileSync(join(__dirname,"../../tools/content-review",name,"suspend.sql"),"utf8"));
  for(let n=1;n<=pieces.length;n++){
   await assert.rejects(transaction(db,pieces.slice(0,n).join("\n")+"\nselect 1/0;"),e=>e.code==="22012");
   assert.deepEqual(await access(),prior,"boundary "+n);
   assert.deepEqual(await evidence(),before,"boundary "+n);
  }
  assert.equal((await read()).version,1);await drained();
 });
 await t.test("03G.6Q joint suspension removes every operational entry point and preserves all rows",async()=>{
  await drained();await transaction(db,body);
  const after=await access();
  assert.deepEqual(after.functions,[]);assert.deepEqual(after.usage,[]);
  assert.deepEqual(after.create,[]);assert.deepEqual(after.direct,[]);assert.deepEqual(after.institutionalDirect,[]);
  assert.deepEqual(after.ownerAuth,prior.ownerAuth);
  assert.equal(after.owner,false);assert.deepEqual(after.membership,prior.membership);
  assert.deepEqual(after.policies,prior.policies.filter(p=>!["lcm_preview_active_participants","lcm_pending_review_participants"].includes(p.policyname)));
  assert.deepEqual(await evidence(),before);assert.deepEqual(await state(db),original);
  await assert.rejects(read(),/PREVIEW_UNAVAILABLE/);
  const commands={
   lcm_nomination_login:["nominate(null,null,null,null,null,null)","release_preview(null,null,null,null)","withdraw(null,null)","mandate_history(null)","renew_mandate(null,null,null,null,null,null)","renewal_status(null,null)","supervision_page(null,null,1)"],
   lcm_assessment_login:["assess(null,null,null,null,null,null,null,null)","assess_recorded(null,null,null,null,null,null,null,null,null)","distributed_view(null,null,null,null,null)","reserve_distributed(null,null,null,null,null,null,null)","claim_distributed(null,null,null,null,null,null,null,null,null)","record_distributed(null,null,null,null,null,null,null)"],
   lcm_receipt_login:["recover_receipt(null,null,null,null,null,null)","distributed_status(null,null,null,null,null)"],
   lcm_queue_login:["scoped_queue(null,null,null,null)"],
   lcm_preview_login:["approved_preview(null,null,null,null,null,null)"]
  };
  for(const [role,entries] of Object.entries(commands))for(const fn of entries){
   await probe(role,c=>assert.rejects(c.query("select lcm_review_queue."+fn),e=>e.code==="42501"));
  }
  await drained();assert.deepEqual(await evidence(),before);
 });
};
