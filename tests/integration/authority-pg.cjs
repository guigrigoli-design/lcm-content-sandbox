"use strict";
const assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const {registry}=require("./authority-fixture.cjs");
const {createSessionAwareReviewService}=require("../../tools/content-review/institutional-identity/session-control.cjs");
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
 const make=(r,onLoad=()=>{},session=null)=>{
  const factory=session?createSessionAwareReviewService:createAuthorizedReviewService;
  const service=factory({mode:"local-test",identity,authority:r.contract,readHead:async()=>head,...(session||{}),
   createAdapters:async bound=>{
    const load=createPgQueueLoader(bound,queue);
    return {loadSnapshot:async x=>{const v=await load(x);await onLoad();return v;},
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
  // Disposable-only provider: expire precisely one existing synthetic Auth row.
  // Not a Supabase signOut implementation, no real refresh-token revocation.
  const sessionProviders=(lost=false)=>{
   let changes=0;
   return {verifyToken,readTermination:async({userId,sessionId})=>{
    const {rows}=await db.query(`select user_id as "userId",id as "sessionId",
     floor(extract(epoch from created_at)*1000)::float8 as "createdAt",
     case when not_after<=statement_timestamp() then 'ended' else 'active' end as state
     from auth.sessions where user_id=$1 and id=$2`,[userId,sessionId]);return rows[0]??null;
   },terminateSelf:async({userId,sessionId,createdAt})=>{
    assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
    assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");assert.equal(process.env.PGHOST,"127.0.0.1");
    const r=await db.query(`update auth.sessions set not_after=clock_timestamp()
     where current_database()='lcm_local_increment' and inet_server_port()=5432
     and user_id=$1 and id=$2 and floor(extract(epoch from created_at)*1000)=$3
     and (not_after is null or not_after>statement_timestamp())`,[userId,sessionId,createdAt]);
    if(r.rowCount!==1)throw Error("fixture denied");changes++;
    if(lost)throw Error("fixture lost acknowledgement");return {terminated:true};
   },changes:()=>changes};
  };
  const session=async fn=>{
   const original=(await db.query("select not_after from auth.sessions where id=$1",[reviewer.sessionId])).rows[0].not_after;
   try{await fn();}finally{await db.query("update auth.sessions set not_after=$2 where id=$1",[reviewer.sessionId,original]);}
  };
  await t.test("03G.7D independent service instances deny signed JWT and grants after self logout",async()=>session(async()=>{
   const r=await request(),reg=registry(),providers=sessionProviders(),a=make(reg,()=>{},providers),b=make(reg,()=>{},providers);
   const open=ref(r,"open"),attempt=randomUUID();
   for(const c of [list,open,ref(r,"save"),ref(r,"write")])reg.seed(reviewer,scope(reviewer,c));
   reg.seed(author,scope(author,mine));
   const v=await a(open);await a(ref(r,"save",{attempt,binding:v.view.binding}));
   assert.deepEqual(await a({action:"logout"}),{state:"ended",mayRetry:false});
   assert.deepEqual(await b({action:"session-status"}),{state:"ended",mayRetry:false});
   assert.equal((await verifyToken(tokens.reviewer)).sessionId,reviewer.sessionId);
   await deny(b(list));await deny(b(open));await deny(b(ref(r,"write",{attempt,decision:"approve",reasonCode:"verified_content"})));
   // Even the previous adapter with its synthetic verifier hits the live SQL guard.
   await assert.rejects(createDistributedCheckpoint(server,reviewers,receipt).status(r),/CHECKPOINT_UNAVAILABLE/);
   await assert.rejects(b({action:"logout"}),/SESSION_BLOCKED/);assert.equal(providers.changes(),1);
   assert.equal(await receiptCount(r.id),0);assert.equal((await identity.resolve(tokens.author)).userId,author.userId);
   await withdraw(r);
  }));
  await t.test("03G.7D lost termination response is confirmed only by a separate observation",async()=>session(async()=>{
   const reg=registry(),providers=sessionProviders(true),a=make(reg,()=>{},providers),b=make(reg,()=>{},providers);
   reg.seed(reviewer,scope(reviewer,list));await a(list);
   await assert.rejects(a({action:"logout"}),/SESSION_TERMINATION_UNCONFIRMED/);
   assert.deepEqual(await b({action:"session-status"}),{state:"ended",mayRetry:false});
   await deny(b(list));assert.equal(providers.changes(),1);
  }));
  await t.test("03G.7D session ends during queue read; no stale response leaves the service",async()=>session(async()=>{
   const r=await request(),reg=registry(),providers=sessionProviders(),b=make(reg,()=>{},providers);
   reg.seed(reviewer,scope(reviewer,list));let ended=false;
   const a=make(reg,async()=>{if(!ended){ended=true;await b({action:"logout"});}},providers);
   await deny(a(list));assert.equal(ended,true);assert.equal(providers.changes(),1);
   assert.deepEqual(await b({action:"session-status"}),{state:"ended",mayRetry:false});
   await withdraw(r);
  }));
  await t.test("03G.7F.3 two cryptographic identities, explicit link and live PostgreSQL read-only boundary",async()=>session(async()=>{
   const {createLinkedPrivateBoundary}=await import("../../tools/content-review/dev-integration/linked-private-boundary.mjs");
   const {createIdentityLink}=require("../../tools/content-review/dev-integration/identity-link.cjs");
   const {createAccessVerifier}=require("../../tools/content-review/dev-integration/access-verifier.cjs");
   const vectors=await import("./access-vectors.mjs"),accessKey=await key("RS256","linked-access");
   const access=createAccessVerifier({mode:"local-test",expectedIssuer:vectors.issuer,expectedAudience:vectors.audience,loadKeys:async()=>({issuer:vectors.issuer,keys:[accessKey.jwk]})});
   const makeToken=subject=>sign(accessKey,vectors.claims({sub:subject,iat:stamp-1,exp:stamp+300}));
   const aSubject=randomUUID(),rSubject=randomUUID(),aToken=await makeToken(aSubject),rToken=await makeToken(rSubject);
   const revision="7".repeat(40),rows=[{accessSubject:aSubject,userId:author.userId},{accessSubject:rSubject,userId:reviewer.userId}].map(x=>({...x,id:randomUUID(),accessIssuer:vectors.issuer,accessAudience:vectors.audience,authIssuer:issuer,policyRevision:revision,revokedAt:null,validFrom:Date.now()-1000,validUntil:Date.now()+240000}));
   const link=createIdentityLink({mode:"local-test",policyRevision:revision,readLinks:async q=>rows.filter(x=>x.accessSubject===q.accessSubject||x.userId===q.userId)});
   const r=await request(),reg=registry();
   for(const c of [list,ref(r,"open"),ref(r,"save")])reg.seed(reviewer,scope(reviewer,c));
   reg.seed(author,scope(author,mine));
   let loaded=0,afterLoad=()=>{};
   const makeBoundary=()=>createLinkedPrivateBoundary({mode:"local-test",configuredOrigin:vectors.origin,configuredMarker:"03g7f3-local-only",access,identity,link,authority:reg.contract,readHead:async()=>head,
    loadAsset:async()=>"PRIVATE FIXTURE",createAdapters:async bound=>{
     const load=createPgQueueLoader(bound,queue);
     return {loadSnapshot:async x=>{loaded++;const v=await load(x);await afterLoad();return v;},checkpoint:createDistributedCheckpoint(bound,reviewers,receipt),recover:createRecovery(bound,receipt).recover};
    }});
   const first=makeBoundary(),second=makeBoundary();
   const call=(boundary,token,bearer,command)=>boundary(vectors.request("/console",token,{method:"POST",headers:{Origin:vectors.origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json"},body:JSON.stringify(command)}));
   const rejected=async p=>{const x=await p;assert([403,409].includes(x.status));assert(!JSON.stringify(await x.text()).includes(r.id));};
   await rejected(call(first,aToken,tokens.reviewer,list));await rejected(call(second,rToken,tokens.author,mine));assert.equal(loaded,0);
   const a=await call(first,aToken,tokens.author,mine),b=await call(second,rToken,tokens.reviewer,list);
   assert.equal(a.status,200);assert.equal(b.status,200);assert((await b.json()).items.some(x=>x.id===r.id));
   const opened=await call(second,rToken,tokens.reviewer,ref(r,"open"));assert.equal(opened.status,200);
   const v=await opened.json();assert.equal((await call(second,rToken,tokens.reviewer,ref(r,"save",{attempt:randomUUID(),binding:v.view.binding}))).status,403);
   assert.equal(await receiptCount(r.id),0);
   afterLoad=()=>{rows[1].revokedAt=Date.now();};
   await rejected(call(second,rToken,tokens.reviewer,list));afterLoad=()=>{};
   await rejected(call(first,rToken,tokens.reviewer,list));
   rows[1].revokedAt=null; // fixture restoration, not a supported reactivation operation
   await sessionProviders().terminateSelf({userId:reviewer.userId,sessionId:reviewer.sessionId,createdAt:reviewer.createdAt});
   await rejected(call(second,rToken,tokens.reviewer,list));
   assert.equal((await call(first,aToken,tokens.author,mine)).status,200);
   await withdraw(r);
  }));
  await t.test("03G.7F.4 persistent registry rehearsal",async group=>{
   await require("./authority-registry-pg.cjs")(group,{db,transaction,readFile,author,reviewer,head,identity,tokens,request,withdraw,receiptCount,
    makeAdapters:async bound=>({loadSnapshot:createPgQueueLoader(bound,queue),checkpoint:createDistributedCheckpoint(bound,reviewers,receipt),recover:createRecovery(bound,receipt).recover})});
  });
 }finally{
  await transaction(db,readFile("../../tools/content-review/shared-queue/suspend.sql"));
  await Promise.all([queue.end(),receipt.end()]);
 }
};
