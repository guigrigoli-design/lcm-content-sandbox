"use strict";
const assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const {createStatelessService}=require("../../tools/content-review/distributed-checkpoint/stateless.cjs");
const {createDistributedCheckpoint}=require("../../tools/content-review/distributed-checkpoint/server.cjs");
const {createIdentityContract}=require("../../tools/content-review/institutional-identity/contract.cjs");
const {createPgQueueLoader}=require("../../tools/content-review/shared-queue/server.cjs");
const {createRecovery}=require("../../tools/content-review/review-recovery/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,reviewers,server,login,request,withdraw,receiptCount}=ctx;
 const queue=login("lcm_queue_login","synthetic-queue-only"),receipt=login("lcm_receipt_login","synthetic-receipt-only"),
  other=login("lcm_assessment_login","synthetic-assessment-only");
 const stamp=Date.now(),grants={author:randomUUID(),reviewer:randomUUID()};
 const state={active:true,head:await server.readHead(),changeOnLoad:false};
 // Privileged fixture-only identity reader; never part of the hosted service.
 const identity=createIdentityContract({mode:"local-test",policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
  verifyToken:async bearer=>({...await server.verifySession(bearer),expiresAt:Date.now()+60000}),
  readCurrent:async({userId,sessionId})=>{
   const {rows}=await db.query(`select p.user_id as "userId",s.id as "sessionId",p.role,p.active,p.domain_id as "domainId",
    s.aal::text as aal,floor(extract(epoch from s.created_at)*1000)::float8 as "createdAt",
    case when isfinite(p.session_valid_after) then floor(extract(epoch from p.session_valid_after)*1000)::float8 end as cutoff,
    floor(extract(epoch from s.refreshed_at at time zone 'UTC')*1000)::float8 as "refreshedAt",
    floor(extract(epoch from s.not_after)*1000)::float8 as "notAfter",
    (select count(*)::int from auth.sessions z where z.user_id=p.user_id) as "sessionCount",
    u.deleted_at is not null as deleted,u.is_anonymous as anonymous,
    floor(extract(epoch from u.banned_until)*1000)::float8 as "bannedUntil"
    from public.lcm_profiles p join auth.users u on u.id=p.user_id join auth.sessions s on s.user_id=p.user_id
    where p.user_id=$1 and s.id=$2`,[userId,sessionId]);
   return rows[0];
  }});
 const config=assessment=>({mode:"local-test",identity,readHead:async()=>state.head,
  authorize:async scope=>{
   const who=await server.verifySession(scope.role==="author"?"author":"reviewer");
   return {...scope,id:grants[scope.role],active:state.active&&scope.userId===who.userId&&scope.sessionId===who.sessionId,
    grantedAt:stamp-1000,expiresAt:stamp+300000};
  },
  createAdapters:async bound=>{
   const load=createPgQueueLoader(bound,queue);
   return {loadSnapshot:async c=>{const v=await load(c);if(state.changeOnLoad)state.active=false;return v;},
    checkpoint:createDistributedCheckpoint(bound,assessment,receipt),recover:createRecovery(bound,receipt).recover};
  }});
 const send=(command,bearer="reviewer",pool=reviewers)=>createStatelessService(config(pool)).dispatch({bearer,command});
 const list={action:"list",page:"received"},ref=r=>({page:"received",id:r.id,mandate:r.mandate});
 const open=r=>send({...ref(r),action:"open"});
 const reserve=async r=>{
  const v=await open(r),attempt=randomUUID();assert.equal(v.checkpoint.state,"not_observed");
  assert.deepEqual(await send({...ref(r),action:"save",attempt,binding:v.view.binding}),{saved:true});
  return attempt;
 };
 const cmd=(r,attempt)=>({...ref(r),action:"write",attempt,decision:"approve",reasonCode:"verified_content"});
 const deny=p=>assert.rejects(p,/STATELESS_BLOCKED/);
 const gate=`do $gate$ begin
 if current_database()<>'lcm_local_increment' or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'fixture destination unavailable'; end if; end $gate$;
 set local role lcm_preview_owner;
 grant usage on schema lcm_review_queue to lcm_queue_login;
 grant execute on function lcm_review_queue.scoped_queue(uuid,uuid,text,text) to lcm_queue_login; reset role;`;
 try{
  // Earlier 03G.6K suspension test ran. Restore only the fixture reader,
  // then suspend it again before the seven-component integrated suspension.
  await transaction(db,gate);
  await t.test("03G.6W stateless author and reviewer projections never share identity or attempts",async()=>{
   const r=await request();
   const own=(await send({action:"list",page:"mine"},"author")).items.find(x=>x.id===r.id);
   assert.deepEqual(Object.keys(own).sort(),["id","kind","state","title","version"]);
   const row=(await send(list)).items.find(x=>x.id===r.id);assert.equal(row.checkpoint,"not_observed");assert.equal(row.mandate,r.mandate);
   await deny(send(list,"author"));await deny(send({action:"list",page:"mine"}));
   await deny(send({...list,role:"issuer"}));await deny(send({...ref(r),action:"open"},"author"));
   assert.throws(()=>createStatelessService({...config(reviewers),mode:"production"}),/STATELESS_BLOCKED/);
   await withdraw(r);
  });
  await t.test("03G.6W fresh service per command and independent pools recover the same checkpoint",async()=>{
   const r=await request(),attempt=await reserve(r);
   const recovered=await send({...ref(r),action:"open"},"reviewer",other);
   assert.equal(recovered.checkpoint.state,"reserved");assert.equal(recovered.checkpoint.attempt,attempt);
   assert.equal((await send(list,"reviewer",other)).items.find(x=>x.id===r.id).checkpoint,"reserved");
   const outcomes=await Promise.allSettled([send(cmd(r,attempt)),send(cmd(r,attempt),"reviewer",other)]);
   assert.equal(outcomes.filter(o=>o.status==="fulfilled").length,1);assert.equal(await receiptCount(r.id),1);
   const done=await send({...ref(r),action:"open"},"reviewer",other);
   assert.equal(done.checkpoint.state,"recorded");assert.equal(done.view,undefined);
   const proof=await send({...ref(r),action:"read",attempt},"reviewer",other);
   assert.equal(proof.result.state,"confirmed");assert.equal(proof.result.attempt,attempt);
   await deny(send(cmd(r,attempt)));await deny(send({...ref(r),action:"read",attempt:randomUUID()}));
   await withdraw(r);await deny(send({...ref(r),action:"read",attempt}));
  });
  await t.test("03G.6W ambiguity after claim remains visible without enabling another write",async()=>{
   const r=await request(),attempt=await reserve(r);let commits=0;
   const lost={connect:async()=>{const c=await reviewers.connect();return {release:d=>c.release(d),query:async(q,p)=>{
    const v=await c.query(q,p);if(q==="commit"&&++commits===1)throw Error("lost claim response");return v;
   }};}};
   await assert.rejects(send(cmd(r,attempt),"reviewer",lost),/STATELESS_MUTATION_UNCONFIRMED/);
   assert.equal(commits,1);assert.equal(await receiptCount(r.id),0);
   assert.equal((await send({...ref(r),action:"open"},"reviewer",other)).checkpoint.state,"claimed");
   assert.equal((await send(list,"reviewer",other)).items.find(x=>x.id===r.id).checkpoint,"claimed");
   await deny(send(cmd(r,attempt),"reviewer",other));
   assert.deepEqual((await send({...ref(r),action:"read",attempt},"reviewer",other)).result,{state:"not_visible",mayRetry:false});
   await withdraw(r);
  });
  await t.test("03G.6W loss of grant during queue read and changed revision suppress responses",async()=>{
   const r=await request();state.changeOnLoad=true;
   try{await deny(send(list));}finally{state.changeOnLoad=false;state.active=true;}
   const head=state.head;state.head="b".repeat(40);
   try{await deny(open(r));}finally{state.head=head;}
   const reviewer=(await server.participants()).reviewer;
   await db.query("update auth.sessions set aal='aal1' where id=$1",[reviewer.sessionId]);
   try{await deny(open(r));}finally{await db.query("update auth.sessions set aal='aal2' where id=$1",[reviewer.sessionId]);}
   await withdraw(r);await deny(open(r));
  });
  await t.test("03G.6X actual HTTP over PostgreSQL and fresh service per request",async()=>{
   const {servePersistentLocal}=require("../../tools/content-review/institutional-identity/http-local.cjs");
   let count=0,lose=false,writes=0;
   const http=await servePersistentLocal({mode:"local-test",transport:{dispatch:async input=>{
    count++;const result=await createStatelessService(config(count%2?reviewers:other)).dispatch(input);
    if(input.command.action==="write"){writes++;if(lose)throw Error("synthetic lost response");}
    return result;
   }}});
   const call=async(command,bearer="reviewer",headers={})=>{
    const r=await fetch(http.origin+"/console",{method:"POST",headers:{Origin:http.origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json",...headers},body:JSON.stringify(command)});
    assert.equal(r.headers.get("cache-control"),"no-store");return {status:r.status,data:await r.json()};
   };
   try{
    const r=await request(),attempt=randomUUID();
    const a=await call({action:"list",page:"mine"},"author");assert.equal(a.status,200);assert(a.data.items.some(x=>x.id===r.id));
    assert.equal((await call({...ref(r),action:"open"},"author")).status,409);
    assert.equal((await call(list,"reviewer",{Origin:"https://other.invalid"})).status,403);
    assert.equal((await call({...list,role:"issuer"})).status,400);
    const v=await call({...ref(r),action:"open"});assert.equal(v.status,200);
    assert.equal((await call({...ref(r),action:"save",attempt,binding:v.data.view.binding})).status,200);
    const resumed=await call({...ref(r),action:"open"});assert.equal(resumed.data.checkpoint.attempt,attempt);
    lose=true;const lost=await call(cmd(r,attempt));assert.equal(lost.status,409);assert.equal(lost.data.error,"MUTATION_UNCONFIRMED");
    assert.equal(await receiptCount(r.id),1);
    const done=await call({...ref(r),action:"open"});assert.equal(done.data.checkpoint.state,"recorded");assert.equal(done.data.view,undefined);
    assert.equal((await call({...ref(r),action:"read",attempt})).data.result.state,"confirmed");
    assert.equal((await call(cmd(r,attempt))).status,409);assert.equal(writes,1);
    await withdraw(r);assert.equal((await call({...ref(r),action:"read",attempt})).status,409);
   }finally{await http.close();}
  });
  await t.test("03G.6Y local workerd with real segregated PostgreSQL transport",async()=>{
   await require("./worker-pg-smoke-run.cjs")({...ctx,receipt});
  });
  await t.test("03G.6Z transactional mutations through two local workerd processes",async group=>{
   await require("./worker-pg-write-run.cjs")(group,ctx);
  });
 }finally{
  await transaction(db,readFile("../../tools/content-review/shared-queue/suspend.sql"));
  await Promise.all([queue.end(),receipt.end(),other.end()]);
 }
};
