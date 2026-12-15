"use strict";
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {createTrackedReviewService}=require("../../tools/content-review/review-mandate/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,manager,reviewers,server,request,withdraw,receiptCount,recover}=ctx;
 const {author,reviewer}=await server.participants(),head=await server.readHead();
 const install=readFile("../../tools/content-review/mandate-continuity/install.sql");
 const suspend=readFile("../../tools/content-review/mandate-continuity/suspend.sql");
 const writer=createTrackedReviewService(server,reviewers);
 const renew=async(r,reason="interrupted",session=reviewer.sessionId,base=head,client=manager)=>
  (await client.query("select lcm_review_queue.renew_mandate($1,$2,$3,$4,$5,$6) as id",
   [r.id,r.mandate,session,base,300,reason])).rows[0].id;
 const status=async r=>{
  const c=await manager.connect();
  try{
   await c.query("begin read only");
   return (await c.query("select lcm_review_queue.renewal_status($1,$2) as value",[r.id,r.mandate])).rows[0].value;
  }finally{await c.query("rollback");c.release();}
 };
 const old=async r=>(await db.query("select revoked_at from lcm_review_queue.mandates where id=$1",[r.mandate])).rows[0].revoked_at;
 const command=async(r,attempt=randomUUID())=>({...r,attempt,binding:(await writer.inspect(r)).binding,
  decision:"approve",reasonCode:"verified_content"});
 await t.test("03G.6L installer gates and rollback",async()=>{
  await assert.rejects(transaction(db,install,false),/destination/);
  await assert.rejects(transaction(db,install+"\nselect 1/0;"),e=>e.code==="22012");
  assert.equal((await db.query("select to_regclass('lcm_review_queue.mandate_successions') as rel")).rows[0].rel,null);
  await transaction(db,install);
 });
 await t.test("03G.6L issuer only and read-only reconciliation",async()=>{
  const r=await request();
  await assert.rejects(reviewers.query("select lcm_review_queue.renew_mandate(null,null,null,null,null,null)"),e=>e.code==="42501");
  await assert.rejects(reviewers.query("select lcm_review_queue.renewal_status(null,null)"),e=>e.code==="42501");
  await assert.rejects(manager.query("select * from lcm_review_queue.mandate_successions"),e=>e.code==="42501");
  await assert.rejects(manager.query("select lcm_review_queue.renewal_status($1,$2)",[r.id,r.mandate]),/continuity unavailable/);
  assert.deepEqual(await status(r),{state:"not_visible",mayRetry:false});
  await assert.rejects(renew(r,"expired"),/continuity unavailable/);
  await assert.rejects(renew(r,"session_replaced"),/continuity unavailable/);
  assert.equal(await old(r),null);
  await withdraw(r);
 });
 await t.test("03G.6L failed replacement rolls back old authority and lineage",async()=>{
  const r=await request(),view=await writer.inspect(r);
  await assert.rejects(renew(r,"interrupted",reviewer.sessionId,"b".repeat(40)));
  assert.equal(await old(r),null);
  assert.equal((await writer.inspect(r)).binding,view.binding);
  assert.deepEqual(await status(r),{state:"not_visible",mayRetry:false});
  await withdraw(r);
 });
 await t.test("03G.6L expired mandate can be replaced only by fresh authorization",async()=>{
  const r=await request(),cmd=await command(r);
  await db.query("update lcm_review_queue.mandates set granted_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute' where id=$1",[r.mandate]);
  await assert.rejects(writer.decide(cmd),/REVIEW_UNAVAILABLE/);
  const next=await renew(r,"expired");
  assert.notEqual(next,r.mandate);assert(await old(r));
  const info=await status(r);
  assert.equal(info.state,"recorded");assert.equal(info.next,next);assert.equal(info.reason,"expired");assert.equal(info.mayRetry,false);
  assert.deepEqual(Object.keys(info).sort(),["mayRetry","next","prior","reason","recordedAt","state"]);
  await assert.rejects(renew(r,"expired"));
  assert.notEqual((await writer.inspect({...r,mandate:next})).binding,cmd.binding);
  await withdraw({...r,mandate:next});
 });
 await t.test("03G.6L interrupted attempt is fenced and never replayed under the new mandate",async()=>{
  const r=await request(),cmd=await command(r);
  const next=await renew(r);
  await assert.rejects(writer.decide(cmd),/REVIEW_UNAVAILABLE/);
  await assert.rejects(recover({...r,attempt:cmd.attempt}),/RECOVERY_UNAVAILABLE/);
  const fresh={...r,mandate:next};
  const v=await writer.inspect(fresh);
  assert.notEqual(v.binding,cmd.binding);
  await assert.rejects(writer.decide({...cmd,mandate:next}),/REVIEW_UNAVAILABLE/);
  const receipt=await writer.decide(await command(fresh));
  assert.equal(await receiptCount(r.id),1);
  await assert.rejects(renew(fresh),/continuity unavailable/);
  assert.equal((await recover({...fresh,attempt:receipt.attempt})).decisionId,receipt.decisionId);
  await withdraw(fresh);
 });
 await t.test("03G.6L new AAL2 reviewer session must be explicitly designated",async()=>{
  const r=await request(),cmd=await command(r),replacement=randomUUID();
  await db.query("update auth.sessions set id=$1 where id=$2",[replacement,reviewer.sessionId]);
  try{
   await assert.rejects(writer.inspect(r),/REVIEW_UNAVAILABLE/);
   const newServer={...server,verifySession:async token=>token==="reviewer"?{...reviewer,sessionId:replacement,aal:"aal2"}:server.verifySession(token)};
   const newWriter=createTrackedReviewService(newServer,reviewers);
   await assert.rejects(newWriter.inspect(r),/REVIEW_UNAVAILABLE/);
   const next=await renew(r,"session_replaced",replacement);
   await assert.rejects(newWriter.decide(cmd),/REVIEW_UNAVAILABLE/);
   await assert.rejects(writer.inspect({...r,mandate:next}),/REVIEW_UNAVAILABLE/);
   assert.notEqual((await newWriter.inspect({...r,mandate:next})).binding,cmd.binding);
   await withdraw({...r,mandate:next});
  }finally{await db.query("update auth.sessions set id=$1 where id=$2",[reviewer.sessionId,replacement]);}
 });
 await t.test("03G.6L concurrent issuers produce one successor",async()=>{
  const r=await request();
  const results=await Promise.allSettled([renew(r),renew(r)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  const next=results.find(x=>x.status==="fulfilled").value;
  assert.equal((await status(r)).next,next);
  assert.equal((await db.query("select count(*)::int as n from lcm_review_queue.mandates where submission_id=$1 and revoked_at is null",[r.id])).rows[0].n,1);
  await withdraw({...r,mandate:next});
 });
 await t.test("03G.6L terminal decision wins over waiting renewal or replacement fences writer",async()=>{
  const r=await request(),cmd=await command(r);
  const results=await Promise.allSettled([writer.decide(cmd),renew(r)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  if(results[0].status==="fulfilled"){
   assert.equal(await receiptCount(r.id),1);
   assert.deepEqual(await status(r),{state:"not_visible",mayRetry:false});
   await withdraw(r);
  }else{
   assert.equal(await receiptCount(r.id),0);
   assert.equal((await status(r)).next,results[1].value);
   await withdraw({...r,mandate:results[1].value});
  }
 });
 await t.test("03G.6L committed renewal visible after acknowledgement loss and suspension preserves evidence",async()=>{
  const r=await request(),c=await manager.connect();
  let next;
  try{
   await c.query("begin");
   next=await renew(r,"interrupted",reviewer.sessionId,head,c);
   assert.deepEqual(await status(r),{state:"not_visible",mayRetry:false});
   await c.query("commit");
  }finally{c.release(true);}
  assert.equal((await status(r)).next,next);
  await assert.rejects(renew(r));
  const before=(await db.query("select count(*)::int as n from lcm_review_queue.mandate_successions")).rows[0].n;
  await transaction(db,suspend);
  await assert.rejects(status(r),e=>e.code==="42501");
  await assert.rejects(renew({...r,mandate:next}),e=>e.code==="42501");
  assert.equal((await db.query("select count(*)::int as n from lcm_review_queue.mandate_successions")).rows[0].n,before);
  await withdraw({...r,mandate:next});
 });
};
