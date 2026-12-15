"use strict";
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {createSupervisionReader}=require("../../tools/content-review/mandate-supervision/server.cjs");
const {createTrackedReviewService}=require("../../tools/content-review/review-mandate/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,manager,reviewers,server,request,withdraw,seed,receiptCount}=ctx;
 const {reviewer}=await server.participants(),head=await server.readHead();
 const install=readFile("../../tools/content-review/mandate-supervision/install.sql");
 const suspend=readFile("../../tools/content-review/mandate-supervision/suspend.sql");
 const read=createSupervisionReader(server,manager),writer=createTrackedReviewService(server,reviewers);
 async function all(limit=11,reader=read){
  const items=[];let after=null,pages=0;
  do{
   const p=await reader({after,limit});
   assert.equal(p.countsScope,"page");
   assert.equal(p.counts.administrativeAttention+p.counts.reviewInProgress+p.counts.terminal,p.items.length);
   assert.equal(p.mayRetry,false);
   items.push(...p.items);after=p.next;
   assert(++pages<100);
  }while(after);
  assert.deepEqual(items.map(r=>r.id),[...new Set(items.map(r=>r.id))].sort());
  return items;
 }
 const find=async id=>(await all()).find(x=>x.id===id);
 await t.test("03G.6M installation gate and rollback",async()=>{
  await assert.rejects(transaction(db,install,false),/destination/);
  await assert.rejects(transaction(db,install+"\nselect 1/0;"),e=>e.code==="22012");
  assert.equal((await db.query("select to_regprocedure('lcm_review_queue.supervision_page(text,uuid,integer)') as f")).rows[0].f,null);
  await transaction(db,install);
 });
 await t.test("03G.6M issuer-only read-only inventory and bounded request",async()=>{
  for(const q of ["select * from lcm_review_queue.submissions","select * from lcm_review_queue.receipts","select * from lcm_review_queue.mandate_successions"])
   await assert.rejects(manager.query(q),e=>e.code==="42501");
  await assert.rejects(reviewers.query("select lcm_review_queue.supervision_page(null,null,1)"),e=>e.code==="42501");
  await assert.rejects(manager.query("select lcm_review_queue.supervision_page($1,null,1)",[head]),/supervision unavailable/);
  await assert.rejects(createSupervisionReader(server,reviewers)({after:null,limit:1}),/SUPERVISION_UNAVAILABLE/);
  for(const req of [{after:null,limit:51},{after:"bad",limit:1},{after:null,limit:0},{after:null,limit:1,role:"issuer"}])
   await assert.rejects(read(req),/SUPERVISION_UNAVAILABLE/);
 });
 await t.test("03G.6M inventory pagination and metadata minimization",async()=>{
  const rows=await all(3);
  assert(rows.length>3);
  for(const row of rows){
   assert.deepEqual(Object.keys(row).sort(),["acknowledgement","category","editorialState","expiresAt","id","kind","mandate","mandateState","receiptState","renewals","version"]);
   assert.equal(row.acknowledgement,"not_assessed");
  }
  const expected=(await db.query("select id from lcm_review_queue.submissions where kind='editorial' order by id")).rows.map(r=>r.id);
  assert.deepEqual(rows.map(r=>r.id),expected);
  const counts=(await db.query("select submission_id,count(*)::int as n from lcm_review_queue.mandate_successions group by submission_id")).rows;
  assert(counts.length>0);
  for(const x of counts)assert.equal(rows.find(r=>r.id===x.submission_id).renewals,x.n);
 });
 await t.test("03G.6M unassigned, expiring, expired, revoked and active are distinct",async()=>{
  const id=await seed(),r=await request();
  assert.equal((await find(id)).mandateState,"unassigned");
  assert.equal((await find(r.id)).mandateState,"active");
  await db.query("update lcm_review_queue.mandates set expires_at=clock_timestamp()+interval '60 seconds' where id=$1",[r.mandate]);
  const expiring=await find(r.id);
  assert.equal(expiring.mandateState,"expiring");assert.equal(expiring.category,"administrativeAttention");
  await db.query("update lcm_review_queue.mandates set granted_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute' where id=$1",[r.mandate]);
  assert.equal((await find(r.id)).mandateState,"expired");
  await withdraw(r);
  assert.equal((await find(r.id)).mandateState,"revoked");
 });
 await t.test("03G.6M current mandate with invalid session or revision is ineligible",async()=>{
  const r=await request();
  await db.query("update auth.sessions set aal='aal1' where id=$1",[reviewer.sessionId]);
  try{assert.equal((await find(r.id)).mandateState,"ineligible");}
  finally{await db.query("update auth.sessions set aal='aal2' where id=$1",[reviewer.sessionId]);}
  const stale=createSupervisionReader({...server,readHead:async()=>"b".repeat(40)},manager);
  assert.equal((await all(11,stale)).find(x=>x.id===r.id).mandateState,"ineligible");
  await withdraw(r);
 });
 await t.test("03G.6M editorial finality survives withdrawal and acknowledgement stays unknown",async()=>{
  const r=await request(),attempt=randomUUID(),v=await writer.inspect(r);
  await writer.decide({...r,attempt,binding:v.binding,decision:"return",reasonCode:"missing_evidence"});
  const before=await find(r.id);
  assert.equal(before.editorialState,"decided");assert.equal(before.receiptState,"recorded");
  assert.equal(before.category,"terminal");assert.equal(before.acknowledgement,"not_assessed");
  await withdraw(r);
  const after=await find(r.id);
  assert.equal(after.mandateState,"revoked");assert.equal(after.category,"terminal");
  assert.equal(after.receiptState,"recorded");assert.equal(await receiptCount(r.id),1);
  assert((await all()).some(x=>x.editorialState==="decided"&&x.receiptState==="decision_without_receipt"));
 });
 await t.test("03G.6M read observes withdrawal only after commit",async()=>{
  const r=await request(),c=await manager.connect();
  try{
   await c.query("begin");
   await c.query("select lcm_review_queue.withdraw($1,$2)",[r.id,r.mandate]);
   assert.equal((await find(r.id)).mandateState,"active");
   await c.query("commit");
  }finally{c.release(true);}
  assert.equal((await find(r.id)).mandateState,"revoked");
 });
 await t.test("03G.6N local issuer console reads real PostgreSQL page and bounded history",async()=>{
  const {createSupervisionConsole}=require("../../tools/admin-center/supervision/console.cjs");
  const {createMandateHistoryReader}=require("../../tools/content-review/mandate-supervision/history.cjs");
  const history=createMandateHistoryReader(server,manager);
  const actor={userId:reviewer.userId,sessionId:reviewer.sessionId,role:"issuer",aal:"aal2"};
  const r=await request(),console=createSupervisionConsole({mode:"local-test",authorize:async()=>actor,read,history});
  await assert.rejects(console({action:"history",id:r.id}),/SUPERVISION_BLOCKED/);
  let after=null,found=false;
  do{
   const {page}=await console({action:"list",after,limit:10});
   if(page.items.some(x=>x.id===r.id)){found=true;break;}
   after=page.next;
  }while(after);
  assert(found);
  const result=await console({action:"history",id:r.id});
  assert(result.history.items.some(x=>x.mandate===r.mandate));
  await assert.rejects(console({action:"renew",id:r.id}),/SUPERVISION_BLOCKED/);
  await console({action:"list",after:null,limit:10});
  actor.aal="aal1";
  await assert.rejects(console({action:"list",after:null,limit:10}),/SUPERVISION_BLOCKED/);
  actor.aal="aal2";
  await console({action:"logout"});
  await assert.rejects(console({action:"list",after:null,limit:10}),/SUPERVISION_BLOCKED/);
  await assert.rejects(createMandateHistoryReader(server,reviewers)(r.id),/HISTORY_UNAVAILABLE/);
  const {createIssuerCentral}=require("../../tools/admin-center/supervision/central.cjs");
  const unified=createIssuerCentral({mode:"local-test",dispatch:createSupervisionConsole({mode:"local-test",authorize:async()=>actor,read,history})});
  const h=await unified({page:"home",action:"list"});
  assert.equal(h.profile,"Emissor");assert.equal(h.supervision.countsScope,"page");
  await assert.rejects(unified({page:"management",action:"list"}),/ISSUER_CENTRAL_BLOCKED/);
  let current=await unified({page:"supervision",action:"list"});
  while(!current.supervision.items.some(x=>x.id===r.id)&&current.supervision.next){
   current=await unified({page:"supervision",action:"list",after:current.supervision.next});
  }
  assert(current.supervision.items.some(x=>x.id===r.id));
  assert((await unified({page:"supervision",action:"history",id:r.id})).history.items.some(x=>x.mandate===r.mandate));
  await unified({action:"logout"});
  await withdraw(r);
 });
 await t.test("03G.6M suspension preserves evidence and existing issuer service",async()=>{
  const r=await request(),before=(await db.query("select count(*)::int as n from lcm_review_queue.mandate_successions")).rows[0].n;
  await transaction(db,suspend);
  await assert.rejects(read({after:null,limit:1}),/SUPERVISION_UNAVAILABLE/);
  assert.equal((await db.query("select count(*)::int as n from lcm_review_queue.mandate_successions")).rows[0].n,before);
  await withdraw(r);
 });
};
