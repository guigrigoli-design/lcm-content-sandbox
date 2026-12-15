"use strict";
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {spawnSync}=require("node:child_process");
const {join}=require("node:path");
const {createTrackedReviewService}=require("../../tools/content-review/review-mandate/server.cjs");
const {createRecovery}=require("../../tools/content-review/review-recovery/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,manager,reviewers,server,login,request,withdraw,nominate,receiptCount,service,reviewer}=ctx;
 const sql=readFile("../../tools/content-review/review-recovery/install.sql");
 const receipts=login("lcm_receipt_login","synthetic-receipt-only");
 const writer=createTrackedReviewService(server,reviewers);
 const {recover}=createRecovery(server,receipts);
 const submit=async(r,attempt,decision="approve",reasonCode="verified_content")=>{
  const {binding}=await writer.inspect(r);
  return writer.decide({...r,attempt,binding,decision,reasonCode});
 };
 const invoke=(mode,{id,mandate},attempt)=>{
  const result=spawnSync(process.execPath,[join(__dirname,"recovery-process.cjs")],{
   input:JSON.stringify({mode,id,mandate,attempt}),encoding:"utf8",timeout:15000,
   env:{NODE_PATH:process.env.NODE_PATH,GITHUB_REPOSITORY_ID:process.env.GITHUB_REPOSITORY_ID,
    PGHOST:"127.0.0.1",PGDATABASE:"lcm_local_increment"}});
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
 };
 const audit=async id=>{
  const c=await manager.connect();
  try{
   await c.query("begin read only");
   const result=await c.query("select lcm_review_queue.mandate_history($1) as value",[id]);
   return result.rows[0].value;
  }finally{await c.query("rollback");c.release();}
 };
 const unavailable=promise=>assert.rejects(promise,/RECOVERY_UNAVAILABLE/);
 try{
  await db.query("create role lcm_receipt_login login noinherit password 'synthetic-receipt-only'");
  await t.test("interrupted receipt installation preserves existing review access",async()=>{
   await assert.rejects(transaction(db,sql+"\nselect 1/0;"),e=>e.code==="22012");
   assert.equal((await db.query("select to_regclass('lcm_review_queue.receipts') as rel")).rows[0].rel,null);
   const r=await request();
   await service.inspect(r);
   await withdraw(r);
  });
  await transaction(db,sql);
  await t.test("reader cannot issue decisions and assessor cannot bypass tracking",async()=>{
   for(const [pool,query] of [
    [receipts,"select lcm_review_queue.assess_recorded(null,null,null,null,null,null,null,null,null)"],
    [reviewers,"select lcm_review_queue.assess(null,null,null,null,null,null,null,null)"],
    [reviewers,"select lcm_review_queue.recover_receipt(null,null,null,null,null,null)"],
    [manager,"select lcm_review_queue.recover_receipt(null,null,null,null,null,null)"],
    [receipts,"select lcm_review_queue.mandate_history(null)"],
    [receipts,"select * from lcm_review_queue.receipts"],
    [reviewers,"delete from lcm_review_queue.receipts where false"]]){
    await assert.rejects(pool.query(query),e=>e.code==="42501");
   }
  });
  await t.test("commit then lost acknowledgement, receipt recovered by new process",async()=>{
   const r=await request(),attempt=randomUUID();
   assert.deepEqual(invoke("lost",r,attempt),{state:"REVIEW_COMMIT_UNCONFIRMED",commits:1});
   const result=invoke("read",r,attempt);
   assert.equal(result.state,"confirmed");
   assert.equal(result.attempt,attempt);
   assert.equal(result.decision,"approve");
   assert.equal(result.mayRetry,false);
   const {rows}=await db.query("select decision_id from lcm_review_queue.decisions where submission_id=$1",[r.id]);
   assert.equal(rows.length,1);
   assert.equal(result.decisionId,rows[0].decision_id);
   assert.deepEqual(await recover({...r,attempt}),result);
   await assert.rejects(submit(r,attempt),/REVIEW_UNAVAILABLE/);
   assert.equal(await receiptCount(r.id),1);
  });
  await t.test("rollback and lost acknowledgement never authorizes replay",async()=>{
   const r=await request(true),attempt=randomUUID();
   assert.deepEqual(invoke("aborted",r,attempt),{state:"REVIEW_COMMIT_UNCONFIRMED",commits:1});
   assert.deepEqual(invoke("read",r,attempt),{state:"not_visible",mayRetry:false});
   assert.equal(await receiptCount(r.id),0);
   assert.equal((await db.query("select * from lcm_review_queue.receipts where attempt=$1",[attempt])).rowCount,0);
  });
  await t.test("concurrent reader sees no uncommitted receipt, then sees the commit",async()=>{
   const r=await request(),attempt=randomUUID();
   let observed;
   const proxy={connect:async()=>{
    const c=await reviewers.connect();
    return {release:discard=>c.release(discard),query:async(q,params)=>{
     if(q==="commit")observed=await recover({...r,attempt});
     return c.query(q,params);
    }};
   }};
   const api=createTrackedReviewService(server,proxy);
   const v=await api.inspect(r);
   const d=await api.decide({...r,attempt,binding:v.binding,decision:"approve",reasonCode:"verified_content"});
   assert.deepEqual(observed,{state:"not_visible",mayRetry:false});
   assert.equal((await recover({...r,attempt})).decisionId,d.decisionId);
  });
  await t.test("same attempt on another proposal rolls back the second decision",async()=>{
   const first=await request(),other=await request(true),attempt=randomUUID();
   const receipt=await submit(first,attempt);
   await assert.rejects(submit(other,attempt),/REVIEW_UNAVAILABLE/);
   assert.equal(await receiptCount(other.id),0);
   assert.equal((await recover({...first,attempt})).decisionId,receipt.decisionId);
   assert.deepEqual(await recover({...first,attempt:randomUUID()}),{state:"unmatched",mayRetry:false});
   await unavailable(recover({...first,mandate:other.mandate,attempt}));
  });
  await t.test("racing decisions confirm the winning attempt only",async()=>{
   const r=await request(),{binding}=await writer.inspect(r);
   const attempts=[randomUUID(),randomUUID()];
   const results=await Promise.allSettled(attempts.map(attempt=>writer.decide({...r,binding,attempt,decision:"return",reasonCode:"missing_evidence"})));
   assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
   for(const [i,attempt] of attempts.entries()){
    const item=await recover({...r,attempt});
    if(results[i].status==="fulfilled"){
     assert.equal(item.decisionId,results[i].value.decisionId);
     assert.equal(item.decision,"return");
    }else assert.deepEqual(item,{state:"unmatched",mayRetry:false});
   }
   assert.equal(await receiptCount(r.id),1);
  });
  await t.test("author, changed MFA, revoked mandate and stale revision cannot read a receipt",async()=>{
   const r=await request(),attempt=randomUUID();
   await submit(r,attempt,"reject","policy_conflict");
   assert.equal((await recover({...r,attempt})).decision,"reject");
   await unavailable(recover({...r,attempt,bearer:"author"}));
   await unavailable(createRecovery({...server,readHead:async()=>"c".repeat(40)},receipts).recover({...r,attempt}));
   await db.query("update auth.sessions set aal='aal1' where id=$1",[reviewer.sessionId]);
   try{await unavailable(recover({...r,attempt}));}finally{await db.query("update auth.sessions set aal='aal2' where id=$1",[reviewer.sessionId]);}
   await withdraw(r);
   await unavailable(recover({...r,attempt}));
   assert.equal(await receiptCount(r.id),1);
  });
  await t.test("panel restores a saved attempt after loss of the service response",async()=>{
   const {createDecisionFlow}=await import("../../tools/content-review/review-recovery/panel.mjs");
   const r=await request(true),v=await writer.inspect(r);
   let saved,writes=0;
   const config={id:r.id,mandate:r.mandate,
    save:async x=>{saved=JSON.stringify(x);return true;},
    write:async x=>{writes++;await writer.decide({...x,bearer:r.bearer});throw Error("lost response");},
    read:x=>recover({...x,bearer:r.bearer})};
   const first=createDecisionFlow(config);
   const command={binding:v.binding,decision:"approve",reasonCode:"verified_content"};
   assert.equal((await first.submit(command)).state,"unconfirmed");
   const reopened=createDecisionFlow({...config,previous:JSON.parse(saved)});
   await assert.rejects(reopened.submit(command),/INVALID_REVIEW_STATE/);
   const result=await reopened.consult();
   assert.equal(result.state,"confirmed");
   assert.equal(result.receipt.attempt,JSON.parse(saved).attempt);
   assert.equal(writes,1);
   assert.equal(await receiptCount(r.id),1);
  });
  await t.test("03G.6G desk checks the assigned proposal and retrieves its PostgreSQL receipt",async()=>{
   const {createReviewDesk}=await import("../../tools/admin-center/reviewer/desk.mjs");
   const r=await request(),ref={id:r.id,mandate:r.mandate};
   const authorize=async()=>{
    const {rows}=await db.query("select revoked_at,expires_at from lcm_review_queue.mandates where id=$1 and reviewer_id=$2",[r.mandate,reviewer.userId]);
    return {...await server.verifySession(r.bearer),bearer:r.bearer,items:rows.map(x=>({...ref,version:1,kind:"news",
     title:"Ensaio",expiresAt:x.expires_at.getTime(),revoked:!!x.revoked_at}))};
   };
   const desk=createReviewDesk({mode:"local-test",authorize,writer,reader:{recover}});
   assert.equal((await desk({action:"list"})).items.length,1);
   const {view}=await desk({action:"open",...ref});
   const attempt=randomUUID();
   await desk({action:"save",...ref,attempt});
   const cmd={action:"write",...ref,attempt,decision:"approve",reasonCode:"verified_content",binding:view.binding};
   const {result}=await desk(cmd);
   await assert.rejects(desk(cmd));
   assert.equal((await desk({action:"read",...ref,attempt})).result.decisionId,result.decisionId);
   await withdraw(r);
   assert.equal((await desk({action:"list"})).items[0].state,"revoked");
   await assert.rejects(desk({action:"read",...ref,attempt}));
  });
  await t.test("03G.6H central retrieves PostgreSQL decision after reopening private references",async t=>{
   const fs=require("node:fs"),key=require("node:crypto").randomBytes(32);
   const {openStore}=require("../../tools/admin-center/reviewer/checkpoint-store.cjs");
   const {createReviewCenter}=await import("../../tools/admin-center/reviewer/center.mjs");
   const dir=fs.mkdtempSync(join(require("node:os").tmpdir(),"lcm-central-"));
   let checkpoints=openStore(dir,key);
   t.after(()=>{checkpoints.close();fs.rmSync(dir,{recursive:true,force:true});});
   const r=await request(),ref={id:r.id,mandate:r.mandate};
   const authorize=async()=>{
    const {rows}=await db.query("select revoked_at,expires_at from lcm_review_queue.mandates where id=$1 and reviewer_id=$2",[r.mandate,reviewer.userId]);
    return {...await server.verifySession(r.bearer),role:"reviewer",bearer:r.bearer,items:rows.map(x=>({...ref,version:1,kind:"news",
     title:"Ensaio",expiresAt:x.expires_at.getTime(),revoked:!!x.revoked_at}))};
   };
   const start=()=>createReviewCenter({mode:"local-test",authorize,writer,reader:{recover},checkpoints});
   const first=start(),page="received",attempt=randomUUID();
   const {view}=await first({page,action:"open",...ref});
   await first({page,action:"save",...ref,attempt});
   const cmd={page,action:"write",...ref,attempt,decision:"approve",reasonCode:"verified_content",binding:view.binding};
   const {result}=await first(cmd);
   checkpoints.close();checkpoints=openStore(dir,key);
   const next=start();
   assert.equal((await next({page:"home",action:"list"})).history,1);
   const {previous}=await next({page:"history",action:"open",...ref});
   assert.equal(previous.attempt,attempt);
   assert.equal((await next({page:"history",action:"read",...previous})).result.decisionId,result.decisionId);
   await assert.rejects(next(cmd));
   assert.equal(await receiptCount(r.id),1);
   await withdraw(r);
   assert.equal((await next({page:"home",action:"list"})).history,0);
  });
  await t.test("issuer history keeps revoked and renewed mandates, with no identity or session values",async()=>{
   const r=await request();
   await withdraw(r);
   const next=await nominate(r.id);
   const history=await audit(r.id);
   assert.equal(history.truncated,false);
   assert.equal(history.items.length,2);
   assert.equal(history.items[0].mandate,next);
   assert.equal(history.items[0].state,"active");
   assert.equal(history.items[1].state,"revoked");
   assert.equal(history.items[1].mandate,r.mandate);
   for(const row of history.items)assert.deepEqual(Object.keys(row).sort(),["expiresAt","grantedAt","mandate","revokedAt","state"]);
  });
  await t.test("03G.6K shared queue in disposable PostgreSQL",async group=>{
   await require("./shared-queue-pg.cjs")(group,{...ctx,recover});
  });
  await t.test("03G.6L mandate continuity in disposable PostgreSQL",async group=>{
   await require("./mandate-continuity-pg.cjs")(group,{...ctx,recover});
  });
  await t.test("03G.6M issuer supervision in disposable PostgreSQL",async group=>{
   await require("./mandate-supervision-pg.cjs")(group,{...ctx,recover});
  });
  await t.test("03G.6V distributed checkpoints in disposable PostgreSQL",async group=>{
   await require("./distributed-checkpoint-pg.cjs")(group,{...ctx,recover});
  });
  await t.test("03G.7C explicit authority and signed JWT over disposable PostgreSQL",async group=>{
   await require("./authority-pg.cjs")(group,ctx);
  });
 }finally{await receipts.end();}
};
