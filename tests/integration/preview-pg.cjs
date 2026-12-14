"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const {Pool}=require("pg"),{createHash}=require("node:crypto");
const {preview}=require("../../tools/content-review/editorial-read-server.cjs");
const sql=f=>readFileSync(join(__dirname,f),"utf8");
const uuid=n=>String(n).repeat(8)+"-1111-4111-8111-111111111111";
const [author,reviewer]=[1,3].map(i=>({userId:uuid(i),sessionId:uuid(i+1)}));
const head="a".repeat(40),id=uuid(5),draft=uuid(6),decision=uuid(7);
const server={verifySession:async()=>({...reviewer,aal:"aal2"}),participants:async()=>({author,reviewer}),readHead:async()=>head};
const label={pt:"Teste",en:"Test",es:"Prueba"};
const news=JSON.stringify([{title:label,desc:label,image:"test.png"}]);
const events=JSON.stringify([{id:1,active:true,day:"2",month:label,type:label,title:label,desc:label,time:"14h",material_link:"test.pdf"}]);
const hash=s=>createHash("sha256").update(s).digest("hex");
const database="lcm_local_preview";
async function seed(db,path,content){
 await db.query("truncate lcm_review_queue.decisions,lcm_review_queue.submissions,lcm_admin_drafts.versions,lcm_admin_drafts.drafts");
 await db.query("insert into lcm_admin_drafts.drafts(actor_id,draft_id,base_sha,path) values($1,$2,$3,$4)",[author.userId,draft,head,path]);
 await db.query("insert into lcm_admin_drafts.versions values($1,$2,1,$3,$4,$5,now())",[author.userId,draft,author.sessionId,content,hash(content)]);
 await db.query("insert into lcm_review_queue.submissions values($1,'editorial',$2,$3,$4,$5,1,0,$6,$7,now())",[id,author.userId,reviewer.userId,author.sessionId,draft,head,hash(content)]);
 await db.query("insert into lcm_review_queue.decisions select id,$1,reviewer_id,$2,lcm_review_queue.evidence(q),'approve','verified_content',now() from lcm_review_queue.submissions q",[decision,reviewer.sessionId]);
}
test("03G.6C disposable PostgreSQL 17, isolated reader",async t=>{
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGDATABASE,"lcm_local_ci");
 assert.equal(process.env.PGHOST,"127.0.0.1");
 const local={host:"127.0.0.1",port:5432,ssl:false,max:1,connectionTimeoutMillis:3000};
 const root=new Pool({...local,database:"lcm_local_ci",user:"postgres",password:"disposable_ci_only"});
 const db=new Pool({...local,database,user:"postgres",password:"disposable_ci_only"});
 const reader=new Pool({...local,database,user:"lcm_preview_login",password:"synthetic-local-reader-only"});
 const read=(s=server)=>preview(s,reader,database,{id,bearer:"synthetic"});
 const expectDenied=async s=>assert.rejects(read(s),/^Error: PREVIEW_UNAVAILABLE$/);
 try{
  assert.match((await root.query("show server_version")).rows[0].server_version,/^17[.]/);
  await root.query("create database lcm_local_preview template template0");
  await db.query(sql("preview-fixtures.sql"));
  await db.query(sql("../../tools/content-review/editorial-read-candidate.sql"));
  await db.query("revoke create on database lcm_local_preview from lcm_preview_owner");
  for(const {userId,sessionId} of [author,reviewer]){
   await db.query("insert into auth.users values($1,null,false,null)",[userId]);
   await db.query("insert into auth.sessions values($1,$2,'aal2',now()-interval '1 minute',now()+interval '1 hour',null)",[sessionId,userId]);
   await db.query("insert into public.lcm_profiles values($1,'administrator',true,now()-interval '1 day')",[userId]);
  }
  await db.query("insert into lcm_content_reservation.policy values(true,3600,600,true)");
  await db.query("insert into lcm_review_queue.assignments values($1,$2,true)",[author.userId,reviewer.userId]);
  for(const [path,content] of [["data_events.json",events],["data_news.json",news]]){
   await t.test("approved "+path,async()=>{
    await seed(db,path,content);
    assert.deepEqual(await read(),{id,path,baseSha:head,version:1,decisionId:decision,contentDigest:hash(content),previewOnly:true,published:false});
   });
  }
  await t.test("reader cannot read raw data, modify a record, create tables or assume owner",async()=>{
   const c=await reader.connect();
   try{
    await c.query("set role lcm_preview_reader");
    for(const q of ["select * from auth.sessions","select * from public.lcm_profiles","select * from lcm_review_queue.decisions",
        "delete from lcm_review_queue.decisions where false","create temp table denied(i int)","set role lcm_preview_owner"]){
      await assert.rejects(c.query(q),e=>e.code==="42501");
    }
    const {rows}=await c.query("select lcm_review_queue.approved_preview($1,$2,$3,$4,$5,$6) as v",[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId,id,head]);
    assert.equal(rows[0].v,null);
   }finally{c.release(true);}
   for(const other of ["anon","authenticated","service_role","lcm_journal_writer","lcm_journal_reader","lcm_journal_decider"]){
    const result=await db.query("select has_function_privilege($1::name,'lcm_review_queue.approved_preview(uuid,uuid,uuid,uuid,uuid,text)','EXECUTE') as allowed",[other]);
    assert.equal(result.rows[0].allowed,false);
   }
  });
  await t.test("unexpected second role blocks the connection",async()=>{
   await db.query("create role lcm_preview_extra nologin; grant lcm_preview_extra to lcm_preview_login");
   try{await expectDenied();}finally{await db.query("revoke lcm_preview_extra from lcm_preview_login");}
   assert.equal((await read()).version,1);
  });
  await t.test("wrong HEAD or reviewer session",async()=>{
   await expectDenied({...server,readHead:async()=>"b".repeat(40)});
   await expectDenied({...server,verifySession:async()=>({...author,aal:"aal2"})});
  });
  for(const table of ["auth.users","auth.sessions","public.lcm_profiles","lcm_review_queue.assignments","lcm_content_reservation.policy"]){
   await db.query("create table original_"+table.split(".").pop().replace("lcm_","")+" as table "+table);
  }
  const variants=[
   ["missing policy","delete from lcm_content_reservation.policy"],
   ["revoked reviewer","update lcm_review_queue.assignments set active=false"],
   ["inactive author","update public.lcm_profiles set active=false where user_id='"+author.userId+"'"],
   ["reviewer AAL1","update auth.sessions set aal='aal1' where id='"+reviewer.sessionId+"'"],
   ["revoked session","update public.lcm_profiles set session_valid_after=now()"],
   ["expired session","update auth.sessions set not_after=now()-interval '1 minute'"],
   ["second session","insert into auth.sessions select '88888888-1111-4111-8111-111111111111',user_id,aal,created_at,not_after,null from auth.sessions limit 1"],
   ["removed user","update auth.users set deleted_at=now()"],
   ["pending decision","delete from lcm_review_queue.decisions"],
   ["rejected decision","update lcm_review_queue.decisions set decision='reject',reason_code='policy_conflict'"],
   ["invalid evidence","update lcm_review_queue.decisions set evidence_hash=repeat('f',64)"],
   ["archived","update lcm_admin_drafts.drafts set archived=true"],
   ["new lifecycle","update lcm_admin_drafts.drafts set lifecycle_revision=1"],
   ["newer version","insert into lcm_admin_drafts.versions select actor_id,draft_id,2,session_id,content,content_digest,now() from lcm_admin_drafts.versions"],
   ["changed content","update lcm_admin_drafts.versions set content='[]',content_digest=encode(sha256(convert_to('[]','UTF8')),'hex')"]
  ];
  for(const [name,change] of variants)await t.test(name,async()=>{
   // Each negative case must be observable by the separate login, then restored.
   const data=await db.query("select (lcm_review_queue.evidence(q)) as evidence from lcm_review_queue.submissions q");
   assert.equal(data.rowCount,1);
   await db.query(change);
   await expectDenied();
   await db.query("truncate auth.users,auth.sessions,public.lcm_profiles,lcm_review_queue.assignments,lcm_content_reservation.policy");
   await db.query("insert into auth.users select * from original_users; insert into auth.sessions select * from original_sessions; insert into public.lcm_profiles select * from original_profiles; insert into lcm_review_queue.assignments select * from original_assignments; insert into lcm_content_reservation.policy select * from original_policy");
   await seed(db,"data_news.json",news);
   assert.equal((await read()).version,1);
  });
  await t.test("invalid payload despite matching hashes",async()=>{
   await seed(db,"data_news.json","[{}]");
   await expectDenied();
  });
 }finally{await Promise.all([root.end(),reader.end(),db.end()]);}
});
