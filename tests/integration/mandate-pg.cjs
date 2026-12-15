"use strict";
// Disposable synthetic sessions. Only proposals are seeded; all decisions go through the service.
const assert=require("node:assert/strict");
const {Pool}=require("pg");
const {createHash}=require("node:crypto");
const {createReviewService}=require("../../tools/content-review/review-mandate/server.cjs");
const {preview}=require("../../tools/content-review/editorial-read-server.cjs");
const {repository}=require("../../tools/content-review/simulation-scope.cjs");
module.exports=async function exercise(t,{db,reader,transaction,author,reviewer,uuid,head,database,local,readFile}){
 assert.equal(database,"lcm_local_increment");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 const sql=readFile("../../tools/content-review/review-mandate/install.sql");
 const login=(user,password)=>new Pool({...local,max:3,database,user,password});
 const manager=login("lcm_nomination_login","synthetic-nomination-only");
 const reviewers=login("lcm_assessment_login","synthetic-assessment-only");
 const server={mode:"local-test",repository,readHead:async()=>head,participants:async()=>({author,reviewer}),
  verifySession:async token=>{
   if(token==="reviewer")return {...reviewer,aal:"aal2"};
   if(token==="author")return {...author,aal:"aal2"};
   throw Error("invalid session");
  }};
 const service=createReviewService(server,reviewers);
 const invoker=async (db,fn,args)=>(await db.query("select lcm_review_queue."+fn+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as r",args)).rows[0].r;
 const nominate=(id,who=reviewer,ttl=300)=>invoker(manager,"nominate",[id,author.userId,who.userId,who.sessionId,head,ttl]);
 const release=(r,d)=>invoker(manager,"release_preview",[r.id,r.mandate,d,head]);
 const withdraw=(r,c=manager)=>invoker(c,"withdraw",[r.id,r.mandate]);
 const approved=r=>preview(server,reader,database,{id:r.id,bearer:"reviewer"});
 const decide=(r,v,decision="approve",reasonCode="verified_content")=>service.decide({...r,binding:v.binding,decision,reasonCode});
 const denied=p=>assert.rejects(p,/REVIEW_UNAVAILABLE/);
 const receiptCount=async id=>(await db.query("select count(*)::int as n from lcm_review_queue.decisions where submission_id=$1",[id])).rows[0].n;
 let seq=100;
 async function seed(events=false,bad=false){
  const id=uuid(++seq),draft=uuid(++seq),label={pt:"Teste",en:"Test",es:"Prueba"};
  const content=JSON.stringify(bad?[{}]:events?[{id:1,active:true,day:"2",month:label,type:label,title:label,desc:label,time:"14h",material_link:"test.pdf"}]:[{title:label,desc:label,image:"test.png"}]);
  const digest=createHash("sha256").update(content).digest("hex");
  await db.query("insert into lcm_admin_drafts.drafts(actor_id,draft_id,base_sha,path) values($1,$2,$3,$4)",[author.userId,draft,head,events?"data_events.json":"data_news.json"]);
  await db.query("insert into lcm_admin_drafts.versions values($1,$2,1,$3,$4,$5,now())",[author.userId,draft,author.sessionId,content,digest]);
  await db.query("insert into lcm_review_queue.submissions values($1,'editorial',$2,$3,$4,$5,1,0,$6,$7,now())",[id,author.userId,reviewer.userId,author.sessionId,draft,head,digest]);
  return id;
 }
 async function request(events=false){
  const id=await seed(events);
  return {id,mandate:await nominate(id),bearer:"reviewer"};
 }
 try{
  await db.query("create role lcm_nomination_login login noinherit password 'synthetic-nomination-only'; create role lcm_assessment_login login noinherit password 'synthetic-assessment-only'");
  await t.test("no partially installed powers after interrupted transaction",async()=>{
   await assert.rejects(transaction(db,sql+"\nselect 1/0;"),e=>e.code==="22012");
   assert.equal((await db.query("select to_regclass('lcm_review_queue.mandates') as rel")).rows[0].rel,null);
  });
  await transaction(db,sql);
  await t.test("separate issuer, assessor, reader and no executor",async()=>{
   assert.deepEqual(Object.keys(service),["inspect","decide"]);
   for(const [client,queries] of [
    [manager,["select lcm_review_queue.assess(null,null,null,null,null,null,null,null)"]],
    [reviewers,["select lcm_review_queue.nominate(null,null,null,null,null,null)","select lcm_review_queue.release_preview(null,null,null,null)","select lcm_review_queue.withdraw(null,null)"]],
    [reader,["select lcm_review_queue.assess(null,null,null,null,null,null,null,null)"]]]){
    for(const q of [...queries,"select * from lcm_review_queue.mandates","delete from lcm_review_queue.decisions where false","set role lcm_preview_owner"]){
     await assert.rejects(client.query(q),e=>e.code==="42501");
    }
   }
  });
  await t.test("one designated participant, no self nomination or duplicate active grant",async()=>{
   const id=await seed();
   for(const who of [author,{userId:uuid(80),sessionId:uuid(81)},{...reviewer,sessionId:author.sessionId}]){
    await assert.rejects(nominate(id,who));
   }
   for(const ttl of [0,3601])await assert.rejects(nominate(id,reviewer,ttl));
   await nominate(id);
   await assert.rejects(nominate(id));
  });
  await t.test("author cannot inspect or approve, even with another participant's binding",async()=>{
   const r=await request(),v=await service.inspect(r);
   await denied(service.inspect({...r,bearer:"author"}));
   await denied(decide({...r,bearer:"author"},v));
   await denied(decide({...r,userId:reviewer.userId},v));
   await assert.rejects(invoker(reviewers,"assess",[r.id,r.mandate,author.userId,author.sessionId,head,v.binding,"approve","verified_content"]));
   assert.equal(await receiptCount(r.id),0);
  });
  for(const events of [false,true])await t.test("review and controlled preview of "+(events?"events":"news"),async()=>{
   const r=await request(events),v=await service.inspect(r);
   assert.equal(v.path,events?"data_events.json":"data_news.json");
   assert.equal(v.content[0].title.pt,"Teste");
   const receipt=await decide(r,v);
   assert.deepEqual(Object.keys(receipt),["id","decisionId","decision","reasonCode"]);
   const row=(await db.query("select * from lcm_review_queue.decisions where submission_id=$1",[r.id])).rows[0];
   assert.equal(row.reviewer_id,reviewer.userId);
   assert.equal(row.reviewer_session,reviewer.sessionId);
   assert.equal(row.decision_id,receipt.decisionId);
   await denied(decide(r,v));
   await assert.rejects(approved(r),/PREVIEW_UNAVAILABLE/);
   await assert.rejects(release(r,uuid(42)));
   assert.equal(await release(r,receipt.decisionId),true);
   assert.equal((await approved(r)).decisionId,receipt.decisionId);
   assert.equal(await withdraw(r),true);
   await assert.rejects(approved(r),/PREVIEW_UNAVAILABLE/);
   await assert.rejects(nominate(r.id));
   assert.equal(await receiptCount(r.id),1);
  });
  for(const [action,reason] of [["return","changes_required"],["reject","policy_conflict"]]){
   await t.test(action+" is terminal and cannot be released",async()=>{
    const r=await request(),v=await service.inspect(r),d=await decide(r,v,action,reason);
    assert.equal(d.decision,action);
    await assert.rejects(release(r,d.decisionId));
    await denied(decide(r,v));
    await assert.rejects(approved(r),/PREVIEW_UNAVAILABLE/);
   });
  }
  await t.test("reject invalid reasons, free text, wrong evidence and mismatched proposals",async()=>{
   const r=await request(),v=await service.inspect(r),other=await request();
   await denied(decide(r,v,"approve","changes_required"));
   await denied(decide(r,v,"reject","comment"));
   await denied(decide({...r,comment:"comment"},v));
   await denied(decide(other,v));
   await denied(decide({...r,mandate:other.mandate},v));
   await denied(decide(r,{binding:"f".repeat(64)}));
   assert.equal(await receiptCount(r.id),0);
  });
  await t.test("invalid catalog cannot be reviewed even with a matching content hash",async()=>{
   const id=await seed(false,true);
   await denied(service.inspect({id,mandate:await nominate(id),bearer:"reviewer"}));
  });
  await t.test("a renewed mandate invalidates the previous binding",async()=>{
   const r=await request(),v=await service.inspect(r);
   await withdraw(r);
   await denied(decide(r,v));
   const next={...r,mandate:await nominate(r.id)};
   await denied(decide(next,v));
   assert.notEqual((await service.inspect(next)).binding,v.binding);
  });
  await t.test("expiry is evaluated by the database",async()=>{
   const id=await seed(),r={id,mandate:await nominate(id,reviewer,1),bearer:"reviewer"};
   const v=await service.inspect(r);
   await db.query("select pg_sleep(1.05)");
   await denied(decide(r,v));
   assert.equal(await receiptCount(id),0);
  });
  await t.test("session, assignment, HEAD and version are rechecked before decision",async()=>{
   const r=await request(),v=await service.inspect(r);
   for(const actor of [author,reviewer]){
    await db.query("update auth.sessions set aal='aal1' where id=$1",[actor.sessionId]);
    try{await denied(decide(r,v));}finally{await db.query("update auth.sessions set aal='aal2' where id=$1",[actor.sessionId]);}
   }
   await db.query("update lcm_review_queue.assignments set active=false");
   try{await denied(decide(r,v));}finally{await db.query("update lcm_review_queue.assignments set active=true");}
   await denied(createReviewService({...server,readHead:async()=>"b".repeat(40)},reviewers).inspect(r));
   await db.query("insert into lcm_admin_drafts.versions select v.actor_id,v.draft_id,2,v.session_id,v.content,v.content_digest,now() from lcm_admin_drafts.versions v join lcm_review_queue.submissions q on q.draft_id=v.draft_id where q.id=$1",[r.id]);
   await denied(decide(r,v));
   assert.equal(await receiptCount(r.id),0);
  });
  await t.test("two simultaneous decisions result in one terminal row",async()=>{
   const r=await request(),v=await service.inspect(r);
   const results=await Promise.allSettled([decide(r,v),decide(r,v,"reject","invalid_content")]);
   assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
   assert.equal(await receiptCount(r.id),1);
  });
  await t.test("a decision waiting behind a revocation must fail",async()=>{
   const r=await request(),v=await service.inspect(r),c=await manager.connect();
   let pending;
   try{
    await c.query("begin");
    await withdraw(r,c);
    pending=denied(decide(r,v));
    let waiting=false;
    for(let i=0;i<50&&!waiting;i++){
     const q=await db.query("select exists(select from pg_stat_activity where datname=current_database() and usename='lcm_assessment_login' and wait_event_type='Lock') as waiting");
     waiting=q.rows[0].waiting;
     if(!waiting)await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.equal(waiting,true);
    await c.query("commit");
   }finally{c.release(true);}
   await pending;
   assert.equal(await receiptCount(r.id),0);
  });
  await t.test("03G.6F receipt recovery after interruption",async group=>{
   await require("./recovery-pg.cjs")(group,{db,transaction,readFile,manager,reviewers,server,login,request,withdraw,nominate,receiptCount,service,reviewer,seed});
  });
 }finally{await Promise.all([manager.end(),reviewers.end()]);}
};
