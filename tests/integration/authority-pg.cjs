"use strict";
const assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const {registry}=require("./authority-fixture.cjs");
const {createAuthorizedReviewService}=require("../../tools/content-review/institutional-identity/authority.cjs");
const {createIdentityContract}=require("../../tools/content-review/institutional-identity/contract.cjs");
const {createJwtVerifier}=require("../../tools/content-review/institutional-identity/jwt-verifier.cjs");
const {createPgQueueLoader}=require("../../tools/content-review/shared-queue/server.cjs");
const {createDistributedCheckpoint}=require("../../tools/content-review/distributed-checkpoint/server.cjs");
const {createRecovery}=require("../../tools/content-review/review-recovery/server.cjs");
module.exports=async function exercise(t,ctx){
 const {db,transaction,readFile,reviewers,server,login,request,withdraw,receiptCount}=ctx;
 const queue=login("lcm_queue_login","synthetic-queue-only"),receipt=login("lcm_receipt_login","synthetic-receipt-only");
 const {key,sign,claims,issuer}=await import("./jwt-vectors.mjs"),k=await key("ES256","authority-fixture");
 const stamp=Math.floor(Date.now()/1000),participants=await server.participants(),head=await server.readHead();
 const token=async a=>sign(k,claims({sub:a.userId,session_id:a.sessionId,iat:stamp-1,exp:stamp+300,
  user_metadata:{role:"administrator"},app_metadata:{role:"issuer"}}));
 const tokens={author:await token(participants.author),reviewer:await token(participants.reviewer)};
 const verifyToken=createJwtVerifier({mode:"local-test",expectedIssuer:issuer,allowedAlgorithms:["ES256"],loadKeys:async()=>({issuer,keys:[k.jwk]})});
 const identity=createIdentityContract({mode:"local-test",verifyToken,policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
  readCurrent:async({userId,sessionId})=>{
   // Privileged fixture-only read. Not a proposed production identity provider.
   const {rows}=await db.query(`select p.user_id as "userId",s.id as "sessionId",p.role,p.active,p.domain_id as "domainId",
    s.aal::text as aal,floor(extract(epoch from s.created_at)*1000)::float8 as "createdAt",
    case when isfinite(p.session_valid_after) then floor(extract(epoch from p.session_valid_after)*1000)::float8 end as cutoff,
    floor(extract(epoch from s.refreshed_at at time zone 'UTC')*1000)::float8 as "refreshedAt",
    floor(extract(epoch from s.not_after)*1000)::float8 as "notAfter",
    (select count(*)::int from auth.sessions z where z.user_id=p.user_id) as "sessionCount",
    u.deleted_at is not null as deleted,u.is_anonymous as anonymous,
    floor(extract(epoch from u.banned_until)*1000)::float8 as "bannedUntil"
    from public.lcm_profiles p join auth.users u on u.id=p.user_id join auth.sessions s on s.user_id=p.user_id
    where p.user_id=$1 and s.id=$2`,[userId,sessionId]);return rows[0];
  }});
 const author=await identity.resolve(tokens.author),reviewer=await identity.resolve(tokens.reviewer);
 assert.equal(author.role,"administrator");assert.equal(reviewer.role,"researcher");
 const list={action:"list",page:"received"},mine={action:"list",page:"mine"};
 const ref=(r,action,extra={})=>({action,page:"received",id:r.id,mandate:r.mandate,...extra});
 const scope=(a,c)=>({userId:a.userId,sessionId:a.sessionId,role:a.eligibleFor[0],head,action:c.action,page:c.page,proposal:c.id??null,mandate:c.mandate??null});
 const make=(r,onLoad=()=>{})=>{
  const service=createAuthorizedReviewService({mode:"local-test",identity,authority:r.contract,readHead:async()=>head,
   createAdapters:async bound=>{
    const load=createPgQueueLoader(bound,queue);
    return {loadSnapshot:async x=>{const v=await load(x);onLoad();return v;},
     checkpoint:createDistributedCheckpoint(bound,reviewers,receipt),recover:createRecovery(bound,receipt).recover};
   }});
  return (command,who="reviewer")=>service.dispatch({bearer:tokens[who],command});
 };
 const deny=p=>assert.rejects(p,/STATELESS_BLOCKED/);
 const gate=`do $gate$ begin
 if current_database()<>'lcm_local_increment' or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'fixture destination unavailable'; end if; end $gate$;
 set local role lcm_preview_owner;
 grant usage on schema lcm_review_queue to lcm_queue_login;
 grant execute on function lcm_review_queue.scoped_queue(uuid,uuid,text,text) to lcm_queue_login; reset role;`;
 try{
  await transaction(db,gate);
  await t.test("03G.7C real signed JWT and explicit command grants over disposable PostgreSQL",async()=>{
   const r=await request(),reg=registry(),send=make(reg),open=ref(r,"open");
   await deny(send(list));reg.seed(reviewer,scope(reviewer,list));reg.seed(author,scope(author,mine));
   assert((await send(list)).items.some(x=>x.id===r.id));assert((await send(mine,"author")).items.some(x=>x.id===r.id));
   await deny(send(open));reg.seed(reviewer,scope(reviewer,open));const v=await send(open),attempt=randomUUID();
   const save=ref(r,"save",{attempt,binding:v.view.binding});await deny(send(save));reg.seed(reviewer,scope(reviewer,save));
   assert.deepEqual(await send(save),{saved:true});
   const write=ref(r,"write",{attempt,decision:"approve",reasonCode:"verified_content"});await deny(send(write));
   const g=reg.seed(reviewer,scope(reviewer,write));g.revokedAt=Date.now();await deny(send(write));assert.equal(await receiptCount(r.id),0);
   // Replace the revoked fixture record explicitly, not on demand.
   reg.grants.splice(reg.grants.indexOf(g),1);reg.seed(reviewer,scope(reviewer,write));
   const done=await send(write);assert.equal(await receiptCount(r.id),1);
   const read=ref(r,"read",{attempt});await deny(send(read));reg.seed(reviewer,scope(reviewer,read));
   assert.equal((await send(read)).result.decisionId,done.result.decisionId);
   reg.authority.active=false;await deny(send(read));await withdraw(r);
  });
  await t.test("03G.7C authority or grant changes while serving suppress the response",async()=>{
   const r=await request(),reg=registry(),g=reg.seed(reviewer,scope(reviewer,list));
   await deny(make(reg,()=>{reg.authority.validUntil-=1;})(list));
   const other=registry(),h=other.seed(reviewer,scope(reviewer,list));
   await deny(make(other,()=>{h.id=randomUUID();})(list));
   assert.equal(await receiptCount(r.id),0);await withdraw(r);
  });
 }finally{
  await transaction(db,readFile("../../tools/content-review/shared-queue/suspend.sql"));
  await Promise.all([queue.end(),receipt.end()]);
 }
};
