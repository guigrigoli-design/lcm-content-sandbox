"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {Pool}=require("pg");
const {join}=require("node:path");
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {preview}=require("../../tools/content-review/editorial-read-server.cjs");
const {compare,files}=require("../../tools/content-review/access-history.cjs");
const baseline=require("../../tools/content-review/access-history-03g6b.json");
const readFile=f=>readFileSync(join(__dirname,f),"utf8");
const dir="../fixtures/access-03g6d";
const install=readFile("../../tools/content-review/preview-increment/install.sql");
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const author={userId:uuid(1),sessionId:uuid(2)},reviewer={userId:uuid(3),sessionId:uuid(4)};
const id=uuid(5),draft=uuid(6),decision=uuid(7),head="a".repeat(40);
const server={verifySession:async()=>({...reviewer,aal:"aal2"}),participants:async()=>({author,reviewer}),readHead:async()=>head};
const database="lcm_local_increment";
const marker="set local lcm.preview_stage='rehearsal'";
async function transaction(db,body,stage=true){
 const c=await db.connect();
 try{
  await c.query("begin");
  if(stage)await c.query(marker);
  await c.query(body);
  await c.query("commit");
 }catch(e){await c.query("rollback");throw e;}
 finally{c.release();}
}
async function state(db){
 const result=await db.query(`select
   (select jsonb_agg(to_jsonb(p) order by user_id) from public.lcm_profiles p) as profiles,
   (select jsonb_agg(to_jsonb(a) order by id) from public.lcm_access_audit a) as audit,
   (select count(*)::int from public.lcm_invite_attempts) as invites,
   (select pg_get_indexdef('public.lcm_single_administrator'::regclass)) as unique_admin,
   (select jsonb_agg(pg_get_functiondef(p.oid) order by p.oid) from pg_proc p
    where pronamespace in ('public'::regnamespace,'lcm_private'::regnamespace)) as routines`);
 return result.rows[0];
}
async function syntheticSubmission(db){
 const label={pt:"Ensaio",en:"Test",es:"Prueba"};
 const content=JSON.stringify([{title:label,desc:label,image:"teste.png"}]);
 const digest=createHash("sha256").update(content).digest("hex");
 await db.query("insert into lcm_content_reservation.policy values(true,3600,600,true)");
 await db.query("insert into lcm_review_queue.assignments values($1,$2,true)",[author.userId,reviewer.userId]);
 await db.query("insert into lcm_admin_drafts.drafts(actor_id,draft_id,base_sha,path) values($1,$2,$3,'data_news.json')",[author.userId,draft,head]);
 await db.query("insert into lcm_admin_drafts.versions values($1,$2,1,$3,$4,$5,now())",[author.userId,draft,author.sessionId,content,digest]);
 await db.query("insert into lcm_review_queue.submissions values($1,'editorial',$2,$3,$4,$5,1,0,$6,$7,now())",[id,author.userId,reviewer.userId,author.sessionId,draft,head,digest]);
 await db.query("insert into lcm_review_queue.decisions select id,$1,reviewer_id,$2,lcm_review_queue.evidence(q),'approve','verified_content',now() from lcm_review_queue.submissions q",[decision,reviewer.sessionId]);
 return digest;
}
test("03G.6D incremental rehearsal on the five pinned site migrations",async t=>{
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGDATABASE,"lcm_local_ci");
 assert.equal(process.env.PGHOST,"127.0.0.1");
 const local={host:"127.0.0.1",port:5432,ssl:false,max:1,connectionTimeoutMillis:3000};
 const admin={...local,user:"postgres",password:"disposable_ci_only"};
 const root=new Pool({...admin,database:"lcm_local_ci"});
 const db=new Pool({...admin,database});
 const reader=new Pool({...local,database,user:"lcm_preview_login",password:"synthetic-local-reader-only"});
 let readerClosed=false;
 const read=()=>preview(server,reader,database,{id,bearer:"synthetic"});
 const deny=()=>assert.rejects(read(),/^Error: PREVIEW_UNAVAILABLE$/);
 const scalar=async sql=>(await db.query(sql)).rows[0].v;
 const clean=async()=>{
  assert.equal(await scalar("select count(*)::int v from pg_namespace where nspname in ('lcm_content_reservation','lcm_review_queue','lcm_admin_drafts')"),0);
  assert.equal(await scalar("select has_any_column_privilege('lcm_preview_owner','public.lcm_profiles','SELECT') v"),false);
 };
 try{
  assert.match((await root.query("show server_version")).rows[0].server_version,/^17[.]/);
  await root.query("create database lcm_local_increment template template0");
  await db.query(readFile("increment-fixtures.sql"));
  await t.test("apply exactly five verified files once to empty synthetic Auth",async()=>{
   const plan=compare(files(join(__dirname,dir)),baseline.map(({dev:version,name,sha256})=>({name,version,sha256})));
   assert.equal(plan.length,5);
   for(const {git,name} of plan)await db.query(readFile(dir+"/"+git+"_"+name+".sql"));
   assert.equal(await scalar("select count(*)::int v from pg_proc where pronamespace in ('public'::regnamespace,'lcm_private'::regnamespace)"),15);
  });
  for(const {userId,sessionId} of [author,reviewer]){
   await db.query("insert into auth.users(id,deleted_at,is_anonymous,banned_until) values($1,null,false,null)",[userId]);
   await db.query("insert into auth.sessions values($1,$2,'aal2',now()-interval '1 minute',now()+interval '1 hour',null)",[sessionId,userId]);
  }
  await db.query("insert into public.lcm_profiles(user_id,display_name,role,active) values($1,'Synthetic author','administrator',true)",[author.userId]);
  await t.test("the actual unique index refuses the two-admin fixture",async()=>{
   await assert.rejects(db.query("insert into public.lcm_profiles(user_id,display_name,role,active) values($1,'Synthetic reviewer','administrator',true)",[reviewer.userId]),
    e=>e.code==="23505"&&e.constraint==="lcm_single_administrator");
  });
  await db.query("insert into public.lcm_profiles(user_id,display_name,role,active) values($1,'Synthetic reviewer','researcher',true)",[reviewer.userId]);
  const original=await state(db);
  assert.equal(original.audit.length,2);
  assert.equal(original.invites,0);
  await t.test("03G.7E metadata-only audit rehearsed against the disposable institutional baseline",async()=>{
   const sql=readFile("../../tools/content-review/dev-audit/metadata-readonly.sql");
   const client=await db.connect();
   try{
    const result=await client.query(sql);
    const selects=result.filter(x=>x.command==="SELECT");
    assert.equal(selects.length,9);
    const [env,relations,routines,policies,index,triggers,columns,roles,aggregate]=selects.map(x=>x.rows);
    assert.equal(env[0].read_only,true);assert(env[0].postgres_version>=170000);
    assert.equal(relations.length,3);assert(relations.every(x=>x.rls===true&&x.anon_read===false));
    assert.equal(routines.length,15);assert(routines.every(x=>/^[a-f0-9]{64}$/.test(x.definition_sha256)));
    assert(policies.length>=3);assert(policies.every(x=>/^[a-f0-9]{64}$/.test(x.expression_sha256)));
    assert.equal(index.length,1);assert(index[0].indisunique&&index[0].indisvalid&&index[0].indisready);
    assert(triggers.some(x=>x.trigger_name==="lcm_profile_session_cutoff"));
    assert.equal(columns.length,10);
    assert(roles.every(x=>!x.rolsuper&&!x.rolbypassrls));
    assert.deepEqual(aggregate,[{at_most_one_admin:true,one_active_admin:true}]);
    assert.equal(result.at(-1).command,"ROLLBACK");
    // Evidence comparison only. A different catalog rendering or definition
    // is a finding to reconcile, never permission to mutate DEV.
    const expected=require("../../docs/03g7e-dev-catalog-fingerprints.json");
    const groups=[
     ["routines",routines,x=>x.schema_name+"."+x.routine,"definition_sha256"],
     ["policies",policies,x=>x.schema_name+"."+x.relation_name+"."+x.policy,"expression_sha256"],
     ["index",index,x=>x.index_name,"definition_sha256"],
     ["triggers",triggers,x=>x.trigger_name,"definition_sha256"]
    ];
    const comparison=[];
    for(const [group,rows,key,hash] of groups){
     const actual=new Map(rows.map(x=>[key(x),x[hash]]));
     assert.equal(actual.size,rows.length,"unexpected overload or duplicate catalog identity");
     for(const name of new Set([...Object.keys(expected[group]),...actual.keys()])){
      const reference=expected[group][name],observed=actual.get(name);
      if(reference)assert.match(reference,/^[a-f0-9]{64}$/);
      if(observed)assert.match(observed,/^[a-f0-9]{64}$/);
      comparison.push({group,name,state:!reference?"extra_local":!observed?"missing_local":reference===observed?"equal":"different",...(reference?{reference}:{}),...(observed?{observed}:{})});
     }
    }
    assert.equal(comparison.filter(x=>x.reference).length,21);
    console.log("DEV_CATALOG_COMPARISON "+JSON.stringify({remoteVersion:expected.postgresVersion,localVersion:env[0].postgres_version,results:comparison}));

   }finally{try{await client.query("rollback");}finally{client.release();}}
   assert.deepEqual(await state(db),original);
  });
  await t.test("wrong target or absent transaction marker stops before DDL",async()=>{
   await assert.rejects(transaction(root,install),/destination/);
   await assert.rejects(transaction(db,install,false),/destination/);
   await clean();
  });
  await t.test("unexpected direct grant stops installation",async()=>{
   await db.query("grant select(user_id) on public.lcm_profiles to lcm_preview_login");
   try{await assert.rejects(transaction(db,install),/unexpected data access/);}
   finally{await db.query("revoke select(user_id) on public.lcm_profiles from lcm_preview_login");}
   await clean();
  });
  await t.test("unnecessary Auth column or missing session privilege stops installation",async()=>{
   await db.query("grant select(unrelated_field) on auth.users to lcm_preview_owner");
   try{await assert.rejects(transaction(db,install),/excess session access/);}
   finally{await db.query("revoke select(unrelated_field) on auth.users from lcm_preview_owner");}
   await db.query("revoke select(aal) on auth.sessions from lcm_preview_owner");
   try{await assert.rejects(transaction(db,install),/missing session access/);}
   finally{await db.query("grant select(aal) on auth.sessions to lcm_preview_owner");}
   await clean();
  });
  await t.test("a concurrent installer cannot enter the same transaction boundary",async()=>{
   const other=new Pool({...admin,database});
   try{
    await other.query("begin; select pg_advisory_xact_lock(306,614)");
    await assert.rejects(transaction(db,install),/transaction unavailable/);
    await clean();
   }finally{await other.query("rollback");await other.end();}
  });
  await t.test("failure after final grant rolls back DDL, policy and privileges",async()=>{
   await assert.rejects(transaction(db,install+"\nselect 1/0;"),e=>e.code==="22012");
   await clean();
   assert.deepEqual(await state(db),original);
  });
  await transaction(db,install);
  await t.test("seven protected tables, unchanged access foundation and no reinstallation",async()=>{
   assert.equal(await scalar("select count(*)::int v from pg_class t join pg_namespace n on n.oid=t.relnamespace where n.nspname in ('lcm_content_reservation','lcm_review_queue','lcm_admin_drafts') and relkind='r' and relrowsecurity"),7);
   await assert.rejects(transaction(db,install),/unexpected data access|schema conflict/);
   assert.deepEqual(await state(db),original);
  });
  await t.test("reader has one entry point, no direct tables, profiles or permission editing",async()=>{
   for(const name of ["anon","authenticated","service_role","lcm_preview_login","lcm_preview_reader"]){
    const {rows}=await db.query(`select count(*) filter(where has_function_privilege($1::name,p.oid,'EXECUTE'))::int n
     from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in ('lcm_content_reservation','lcm_admin_drafts','lcm_review_queue')`,[name]);
    assert.equal(rows[0].n,name==="lcm_preview_reader"?1:0);
   }
   const c=await reader.connect();
   try{
    await c.query("set role lcm_preview_reader");
    for(const sql of ["select * from public.lcm_profiles","select * from lcm_review_queue.preview_permissions",
     "update lcm_review_queue.preview_permissions set revoked_at=now()","select * from auth.users","set role lcm_preview_owner"]){
      await assert.rejects(c.query(sql),e=>e.code==="42501");
    }
   }finally{c.release(true);}
  });
  const digest=await syntheticSubmission(db);
  await t.test("assignment and approval without scoped permission are insufficient",deny);
  await db.query(`insert into lcm_review_queue.preview_permissions
    select id,author_id,reviewer_id,$1,'data_news.json',base_sha,now(),now()+interval '20 minutes',null
    from lcm_review_queue.submissions`,[decision]);
  await t.test("one admin, distinct explicitly permitted reviewer and AAL2 can preview",async()=>{
   assert.deepEqual(await read(),{id,path:"data_news.json",baseSha:head,version:1,decisionId:decision,contentDigest:digest,previewOnly:true,published:false});
  });
  const changes=[
   ["revoked permission","revoked_at=now()","revoked_at=null"],
   ["grant not yet effective","granted_at=now()+interval '5 minutes'","granted_at=now()"],
   ["wrong file","path='data_events.json'","path='data_news.json'"],
   ["wrong revision","base_sha=repeat('b',40)","base_sha=repeat('a',40)"],
   ["different reviewer","reviewer_id=gen_random_uuid()","reviewer_id=(select reviewer_id from lcm_review_queue.submissions)"]
  ];
  for(const [name,change,restore] of changes)await t.test(name,async()=>{
   await db.query("update lcm_review_queue.preview_permissions set "+change);
   try{await deny();}finally{await db.query("update lcm_review_queue.preview_permissions set "+restore);}
   assert.equal((await read()).version,1);
  });
  await t.test("expired permission blocks a fresh read",async()=>{
   await db.query("update lcm_review_queue.preview_permissions set granted_at=now(),expires_at=now()+interval '1 millisecond'");
   await db.query("select pg_sleep(0.02)");
   await deny();
   await db.query("update lcm_review_queue.preview_permissions set granted_at=now(),expires_at=now()+interval '20 minutes'");
   assert.equal((await read()).version,1);
  });
  await t.test("MFA required independently for each participant",async()=>{
   for(const actor of [author,reviewer]){
    await db.query("update auth.sessions set aal='aal1' where id=$1",[actor.sessionId]);
    await deny();
    await db.query("update auth.sessions set aal='aal2' where id=$1",[actor.sessionId]);
    assert.equal((await read()).version,1);
   }
  });
  await t.test("a replacement AAL2 session cannot reuse the original decision",async()=>{
   for(const [key,actor] of [["author",author],["reviewer",reviewer]]){
    const next={...actor,sessionId:uuid(9)};
    await db.query("update auth.sessions set id=$1 where user_id=$2",[next.sessionId,actor.userId]);
    try{
     const changed={...server,participants:async()=>({author,reviewer,[key]:next}),
      verifySession:async()=>({...((key==="reviewer")?next:reviewer),aal:"aal2"})};
     await assert.rejects(preview(changed,reader,database,{id,bearer:"synthetic"}),/^Error: PREVIEW_UNAVAILABLE$/);
    }finally{await db.query("update auth.sessions set id=$1 where user_id=$2",[actor.sessionId,actor.userId]);}
    assert.equal((await read()).version,1);
   }
  });
  await t.test("03G.6E scoped review with a single administrator",async group=>{
   await require("./mandate-pg.cjs")(group,{db,reader,transaction,author,reviewer,uuid,head,database,local,readFile});
  });
  await reader.end();readerClosed=true;
  const freshRead=async()=>{
   const pool=new Pool({...local,database,user:"lcm_preview_login",password:"synthetic-local-reader-only"});
   try{return await preview(server,pool,database,{id,bearer:"synthetic"});}
   finally{await pool.end();}
  };
  await t.test("03G.7G.1 eight-component integrated suspension",async group=>{
   await require("./extended-suspension-pg.cjs")(group,{db,root,transaction,local,database,read:freshRead,state,original,author,reviewer,head});
  });
  await t.test("suspended incremental schema cannot be silently reinstalled",async()=>{
   await assert.rejects(transaction(db,install),/schema conflict/);
  });
 }finally{await Promise.all([root.end(),...(readerClosed?[]:[reader.end()]),db.end()]);}
});
