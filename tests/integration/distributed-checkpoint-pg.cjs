"use strict";
const assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const {createDistributedCheckpoint}=require("../../tools/content-review/distributed-checkpoint/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,reviewers,manager,server,login,request,withdraw,receiptCount,recover,reviewer}=ctx;
 const install=readFile("../../tools/content-review/distributed-checkpoint/install.sql");
 const receipts=login("lcm_receipt_login","synthetic-receipt-only");
 const other=login("lcm_assessment_login","synthetic-assessment-only");
 const api=createDistributedCheckpoint(server,reviewers,receipts);
 const next=createDistributedCheckpoint(server,other,receipts);
 const decision={decision:"approve",reasonCode:"verified_content"};
 const reserve=async(r,a=api,attempt=randomUUID())=>{
  const v=await a.view(r);assert.equal((await a.reserve({...r,binding:v.binding,attempt})).saved,true);return {...r,attempt};
 };
 const deny=p=>assert.rejects(p,/CHECKPOINT_(UNAVAILABLE|WRITE_UNCONFIRMED)/);
 try{
  await t.test("03G.6V guarded installation and rollback keep legacy authority intact",async()=>{
   await assert.rejects(transaction(db,install,false),/destination/);
   await assert.rejects(transaction(db,install+"\nselect 1/0;"),e=>e.code==="22012");
   assert.equal((await db.query("select to_regclass('lcm_review_queue.distributed_checkpoints') as rel")).rows[0].rel,null);
   assert.equal((await db.query("select has_function_privilege('lcm_assessment_login','lcm_review_queue.assess_recorded(uuid,uuid,uuid,uuid,text,text,text,text,uuid)','EXECUTE') as ok")).rows[0].ok,true);
   await transaction(db,install);
  });
  await t.test("03G.6V only scoped assessment and receipt interfaces; legacy bypass denied",async()=>{
   for(const [pool,query] of [[reviewers,"select lcm_review_queue.assess_recorded(null,null,null,null,null,null,null,null,null)"],
    [reviewers,"select * from lcm_review_queue.distributed_checkpoints"],[receipts,"select * from lcm_review_queue.distributed_checkpoints"],
    [manager,"select lcm_review_queue.distributed_status(null,null,null,null,null)"],
    [receipts,"select lcm_review_queue.reserve_distributed(null,null,null,null,null,null,null)"],
    [reviewers,"select lcm_review_queue.distributed_status(null,null,null,null,null)"]])
    await assert.rejects(pool.query(query),e=>e.code==="42501");
   const r=await request();await deny(api.view({...r,bearer:"author"}));
   await deny(createDistributedCheckpoint(server,manager,receipts).view(r));
   await withdraw(r);
  });
  await t.test("03G.6V reservation survives separate service instances, exactly one concurrent claim records",async()=>{
   const r=await request(),x=await reserve(r);
   assert.deepEqual(await next.status(r),{state:"reserved",attempt:x.attempt,mayRetry:false});
   await deny(next.reserve({...r,binding:(await next.view(r)).binding,attempt:randomUUID()}));
   const outcomes=await Promise.allSettled([api.decide({...x,...decision}),next.decide({...x,...decision})]);
   assert.equal(outcomes.filter(o=>o.status==="fulfilled").length,1);
   assert.equal(await receiptCount(r.id),1);
   assert.deepEqual(await next.status(r),{state:"recorded",attempt:x.attempt,mayRetry:false});
   assert.equal((await recover(x)).state,"confirmed");await deny(next.decide({...x,...decision}));await withdraw(r);
  });
  await t.test("03G.6V claim acknowledgement lost: new instance reads claim, never sends",async()=>{
   const r=await request(),x=await reserve(r);
   let commits=0;
   const proxy={connect:async()=>{const c=await reviewers.connect();return {release:d=>c.release(d),query:async(q,p)=>{
    const v=await c.query(q,p);if(q==="commit"){commits++;throw Error("synthetic lost acknowledgement");}return v;
   }};}};
   await assert.rejects(createDistributedCheckpoint(server,proxy,receipts).decide({...x,...decision}),/CHECKPOINT_WRITE_UNCONFIRMED/);
   assert.equal(commits,1);assert.equal(await receiptCount(r.id),0);
   assert.deepEqual(await next.status(r),{state:"claimed",attempt:x.attempt,mayRetry:false});
   await deny(next.decide({...x,...decision}));assert.equal(await receiptCount(r.id),0);await withdraw(r);
  });
  await t.test("03G.6V decision rollback preserves durable claim and prevents adapter replay",async()=>{
   const r=await request(true),x=await reserve(r);let commits=0;
   const proxy={connect:async()=>{const c=await reviewers.connect();return {release:d=>c.release(d),query:async(q,p)=>{
    if(q==="commit"&&++commits===2){await c.query("rollback");throw Error("synthetic interruption");}return c.query(q,p);
   }};}};
   await assert.rejects(createDistributedCheckpoint(server,proxy,receipts).decide({...x,...decision}),/CHECKPOINT_WRITE_UNCONFIRMED/);
   assert.equal(await receiptCount(r.id),0);assert.equal((await next.status(r)).state,"claimed");
   assert.deepEqual(await recover(x),{state:"not_visible",mayRetry:false});await deny(next.decide({...x,...decision}));await withdraw(r);
  });
  await t.test("03G.6V committed decision with lost response recovered from separate connection",async()=>{
   const r=await request(),x=await reserve(r);let commits=0;
   const proxy={connect:async()=>{const c=await reviewers.connect();return {release:d=>c.release(d),query:async(q,p)=>{
    const v=await c.query(q,p);if(q==="commit"&&++commits===2)throw Error("synthetic response loss");return v;
   }};}};
   await assert.rejects(createDistributedCheckpoint(server,proxy,receipts).decide({...x,...decision}),/CHECKPOINT_WRITE_UNCONFIRMED/);
   assert.equal(await receiptCount(r.id),1);assert.equal((await next.status(r)).state,"recorded");
   assert.equal((await recover(x)).state,"confirmed");await deny(next.decide({...x,...decision}));await withdraw(r);
  });
  await t.test("03G.6V current session, revision, mandate and unique attempt remain required",async()=>{
   const r=await request(),x=await reserve(r),otherProposal=await request();
   await deny(next.reserve({...otherProposal,binding:(await next.view(otherProposal)).binding,attempt:x.attempt}));
   await deny(createDistributedCheckpoint({...server,readHead:async()=>"b".repeat(40)},other,receipts).status(r));
   const wrong={...server,verifySession:async()=>({...reviewer,sessionId:randomUUID(),aal:"aal2"})};
   await deny(createDistributedCheckpoint(wrong,other,receipts).status(r));
   await deny(next.status({...r,bearer:"author"}));
   await withdraw(r);await deny(next.status(r));await deny(next.decide({...x,...decision}));await withdraw(otherProposal);
  });
  await t.test("03G.6W stateless integrated service",async group=>{
   await require("./stateless-service-pg.cjs")(group,ctx);
  });
 }finally{await Promise.all([receipts.end(),other.end()]);}
};
