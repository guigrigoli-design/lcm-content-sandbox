"use strict";
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {createPgQueueLoader}=require("../../tools/content-review/shared-queue/server.cjs");
const {createTrackedReviewService}=require("../../tools/content-review/review-mandate/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,manager,reviewers,server,login,request,withdraw,receiptCount,recover}=ctx;
 const {author,reviewer}=await server.participants();
 const install=readFile("../../tools/content-review/shared-queue/install.sql");
 const suspend=readFile("../../tools/content-review/shared-queue/suspend.sql");
 const {createSharedQueue}=await import("../../tools/admin-center/reviewer/shared-queue.mjs");
 const {createReviewCenter}=await import("../../tools/admin-center/reviewer/center.mjs");
 const pool=login("lcm_queue_login","synthetic-queue-only"),checkpoints=new Map();
 const loadSnapshot=createPgQueueLoader(server,pool);
 const head=await server.readHead();
 const config={mode:"local-test",readHead:server.readHead,loadSnapshot,checkpoints,verifySession:async token=>{
  if(token==="other")return {...reviewer,userId:"00000000-0000-4000-8000-000000009998",sessionId:"00000000-0000-4000-8000-000000009997",aal:"aal2",role:"reviewer"};
  if(token==="replacement")return {...reviewer,sessionId:"00000000-0000-4000-8000-000000009999",aal:"aal2",role:"reviewer"};
  return {...await server.verifySession(token),role:token==="author"?"author":"reviewer"};
 }};
 const queue=createSharedQueue(config),writer=createTrackedReviewService(server,reviewers);
 const desk=()=>createReviewCenter({mode:"local-test",authorize:()=>queue.reviewer("reviewer"),writer,reader:{recover},checkpoints});
 const list=async q=>(await queue.reviewer(q)).items;
 const visible=async(r,q="reviewer")=>(await list(q)).some(x=>x.id===r.id);
 const actor={...reviewer,aal:"aal2",role:"reviewer",head};
 try{
  await db.query("create role lcm_queue_login login noinherit password 'synthetic-queue-only'");
  await t.test("03G.6K installation gate and rollback preserve existing services",async()=>{
   await assert.rejects(transaction(db,install,false),/destination/);
   await assert.rejects(transaction(db,install+"\nselect 1/0;"),e=>e.code==="22012");
   assert.equal((await db.query("select to_regprocedure('lcm_review_queue.scoped_queue(uuid,uuid,text,text)') as f")).rows[0].f,null);
   await transaction(db,install);
  });
  await t.test("03G.6K separate least-privileged read-only entry point",async()=>{
   for(const sql of ["select * from lcm_review_queue.submissions","select * from lcm_review_queue.mandates",
    "select * from public.lcm_profiles","select * from auth.sessions","delete from lcm_review_queue.decisions where false",
    "select lcm_review_queue.assess_recorded(null,null,null,null,null,null,null,null,null)",
    "select lcm_review_queue.recover_receipt(null,null,null,null,null,null)","set role lcm_preview_owner"]){
    await assert.rejects(pool.query(sql),e=>e.code==="42501");
   }
   await assert.rejects(pool.query("select lcm_review_queue.scoped_queue($1,$2,'reviewer',$3)",[reviewer.userId,reviewer.sessionId,head]),/queue unavailable/);
   await assert.rejects(manager.query("select lcm_review_queue.scoped_queue(null,null,null,null)"),e=>e.code==="42501");
   await assert.rejects(createPgQueueLoader(server,reviewers)(actor),/QUEUE_UNAVAILABLE/);
  });
  await t.test("03G.6K scoped snapshot contains only current authorized metadata",async()=>{
   const r=await request(),snapshot=await loadSnapshot(actor),row=snapshot.rows.find(x=>x.id===r.id);
   assert(row);assert.equal(row.mandate.id,r.mandate);assert.equal(row.title,"Notícia — versão 1");
   assert.equal(row.decided,false);
   for(const key of ["content","contentDigest","binding","decisionId","attempt"])assert(!Object.hasOwn(row,key));
   assert(await visible(r));assert(!await visible(r,"replacement"));
   assert.deepEqual(await list("other"),[]);
   const own=(await queue.author("author")).items.find(x=>x.id===r.id);
   assert.deepEqual(Object.keys(own).sort(),["id","kind","state","title","version"]);
   assert.equal(own.state,"in_review");
   await withdraw(r);
   assert(!await visible(r));
  });
  await t.test("03G.6K fresh reads reject lost MFA, assignment and stale HEAD",async()=>{
   const r=await request();
   for(const who of [author,reviewer]){
    await db.query("update auth.sessions set aal='aal1' where id=$1",[who.sessionId]);
    try{assert(!await visible(r));}finally{await db.query("update auth.sessions set aal='aal2' where id=$1",[who.sessionId]);}
   }
   await db.query("update lcm_review_queue.assignments set active=false");
   try{assert(!await visible(r));}finally{await db.query("update lcm_review_queue.assignments set active=true");}
   assert.deepEqual((await loadSnapshot({...actor,head:"b".repeat(40)})).rows,[]);
   assert(await visible(r));await withdraw(r);
  });
  await t.test("03G.6K separate connections observe only committed revocation",async()=>{
   const r=await request(),c=await manager.connect();
   try{
    await c.query("begin");
    await c.query("select lcm_review_queue.withdraw($1,$2)",[r.id,r.mandate]);
    assert(await visible(r)); // MVCC: uncommitted withdrawal remains invisible
    await c.query("commit");
   }finally{c.release(true);}
   assert(!await visible(r));assert.equal(await receiptCount(r.id),0);
  });
  await t.test("03G.6K real central decides once and recovers via original checkpoint",async()=>{
   const r=await request(),first=desk(),ref={page:"received",id:r.id,mandate:r.mandate},attempt=randomUUID();
   const {view}=await first({...ref,action:"open"});
   await first({...ref,action:"save",attempt});
   const cmd={...ref,action:"write",binding:view.binding,decision:"approve",reasonCode:"verified_content",attempt};
   const {result}=await first(cmd);
   assert.equal(await receiptCount(r.id),1);
   const next=desk();
   const history=await next({page:"history",action:"list"});
   assert.equal(history.items.find(x=>x.id===r.id).decision,"approve");
   assert.equal((await next({...ref,page:"history",action:"read",attempt})).result.decisionId,result.decisionId);
   await assert.rejects(next(cmd));
   assert(!await visible(r,"replacement"));
   checkpoints.clear();assert(!await visible(r));
   await withdraw(r);
  });
  await t.test("03G.6K suspend reader without deleting stored evidence",async()=>{
   const r=await request(),before=await receiptCount(r.id);
   await transaction(db,suspend);
   await assert.rejects(loadSnapshot(actor),/QUEUE_UNAVAILABLE/);
   assert.equal(await receiptCount(r.id),before);
   await withdraw(r); // nomination service remains independent
  });
 }finally{await pool.end();}
};
