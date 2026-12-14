"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {Pool}=require("pg");
const {createLocalPools}=require("../../tools/content-review/local-pools.cjs");
const {createLocalRuntime}=require("../../tools/content-review/local-runtime.cjs");
const {createAuthorizationLookup,createIntentJournal,createExpandedJournal}=require("../../tools/content-review/postgres-adapters.cjs");
const {createJournalReader}=require("../../tools/content-review/expanded-journal-reader.cjs");
const {createDecisionRecorder}=require("../../tools/content-review/expanded-human-decisions.cjs");
const user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222",digest="a".repeat(64),baseSha="c".repeat(40),manifestDigest="b".repeat(64);
const db={Pool,host:"127.0.0.1",port:5432,database:"lcm_local_ci",credentials:Object.fromEntries(["authorizer","writer","reader","decider"].map(k=>[k,{user:"lcm_login_"+k,password:"synthetic-password-"+k}])),limits:{max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:10000,statementTimeoutMs:1000,lockTimeoutMs:500,queryTimeoutMs:3000}};
const origin="http://127.0.0.1:8080",clock=Date.now;
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
function token(aal="aal2"){const now=Math.floor(clock()/1000);return enc({alg:"ES256"})+"."+enc({iss:"https://synthetic.supabase.co/auth/v1",aud:"authenticated",role:"authenticated",aal,is_anonymous:false,sub:user,session_id:session,iat:now-1,exp:now+100})+".c2ln";}
function req(path,body,bearer=token()){return new Request(origin+path,{method:"POST",headers:{origin,authorization:"Bearer "+bearer,"content-type":"application/json"},body:JSON.stringify(body)});}
test("real PostgreSQL driver: privileges, durable journal, timeout and integrated runtime",async()=>{
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGDATABASE,"lcm_local_ci");
 const pools=createLocalPools(db),base={digest,actorId:user,sessionId:session,baseSha,path:"data_intro.json"};
 let runtime;
 try{
  const auth=createAuthorizationLookup({query:pools.authorizationQuery});
  assert.equal((await auth({userId:user,sessionId:session})).role,"administrator");
  assert.equal(await auth({userId:user,sessionId:user}),null);
  const intent=createIntentJournal({query:pools.writerQuery}),execution=createExpandedJournal({query:pools.writerQuery});
  assert.equal(await intent.reserve(base),true);
  assert.equal(await intent.reserve(base),false);
  assert.equal(await intent.record({digest,state:"rehearsed",manifestDigest}),true);
  assert.equal(await execution.reserve({...base,branch:"expanded-review/"+digest,manifestDigest}),true);
  assert.equal(await execution.record({digest,state:"reconciliation_required_tree"}),true);
  const read=createJournalReader({query:pools.readerQuery}),row=await read(digest);
  assert.equal(row.state,"reconciliation_required_tree");assert.equal(row.seq,1);
  await assert.rejects(pools.readerQuery("select session_id from lcm_expanded_execution.reservations",[]),/UNCONFIRMED/);
  await assert.rejects(pools.authorizationQuery("select digest from lcm_expanded_execution.reservations",[]),/UNCONFIRMED/);
  await assert.rejects(pools.writerQuery("select digest from lcm_expanded_execution.reservations",[]),/UNCONFIRMED/);
  await assert.rejects(pools.deciderQuery("select lcm_content_reservation.reserve_intent($1,$2::uuid,$3::uuid,$4,$5)",[digest,user,session,baseSha,base.path]),/UNCONFIRMED/);
  await assert.rejects(pools.readerQuery("select pg_sleep(2)",[]),/UNCONFIRMED/);
  assert.equal((await read(digest)).seq,1);
  const decision=createDecisionRecorder({query:pools.deciderQuery});
  const evidence={decisionId:"33333333-3333-4333-8333-333333333333",digest,seq:1,actorId:user,sessionId:session,decision:"hold",reasonCode:"ambiguous_effect",evidenceStatus:"NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT",evidenceHash:"d".repeat(64),baseDrift:false,commitSha:null,treeSha:null,prNumber:null};
  assert.equal(await decision(evidence),true);assert.equal(await decision(evidence),false);
  // Real driver: validated editorial draft, not an execution reservation.
  const {createDraftService}=require("../../tools/content-review/draft-service.cjs"),fixture=require("../../tools/admin-center/fixtures.js"),plan=require("../../tools/content-review/institutional-read-plan.json");
  const draftId="66666666-6666-4666-8666-666666666666",news=structuredClone(fixture.data.news);news[0].title.pt="Notícia sintética via PostgreSQL";
  const drafts=createDraftService({mode:"local-test",verifySession:async t=>t==="synthetic.draft.token"?auth({userId:user,sessionId:session}):null,readHead:async()=>baseSha,readSnapshot:async sha=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(fixture)}),query:pools.writerQuery});
  const input={bearer:"synthetic.draft.token",id:draftId,expectedVersion:0,baseSha,path:"data_news.json",content:JSON.stringify(news)};
  const saved=await drafts.save(input);assert.equal(saved.version,1);
  const race=await Promise.all([drafts.save({...input,expectedVersion:1}),drafts.save({...input,expectedVersion:1})]);assert.deepEqual(race.map(x=>x.status).sort(),["conflict","saved"]);
  assert.equal((await drafts.load({bearer:input.bearer,id:draftId})).content,input.content);
  assert.equal((await drafts.list({bearer:input.bearer})).drafts[0].version,2);
  await assert.rejects(pools.readerQuery("select lcm_admin_drafts.list($1::uuid,$2::uuid)",[user,session]),/UNCONFIRMED/);
  const {createDraftHandler}=require("../../tools/content-review/draft-http-local.cjs");
  const draftHttp=createDraftHandler({origin,drafts}),invokeDraft=async(path,body)=>{const r=await draftHttp(req("/api/admin/drafts/"+path,body,input.bearer));assert.equal(r.status,200);return (await r.json()).data;};
  const {bearer,...envelope}=input;
  const throughHttp=await invokeDraft("save",{raw:JSON.stringify({...envelope,expectedVersion:2})});assert.equal(throughHttp.version,3);
  assert.equal((await invokeDraft("list",{})).drafts[0].version,3);
  assert.equal((await invokeDraft("load",{id:draftId})).content,input.content);
  assert.equal((await draftHttp(req("/api/admin/drafts/list",{},token("aal1")))).status,403);
  assert.equal((await draftHttp(req("/api/admin/submit",{},input.bearer))).status,404);
  const {createAdmissionDraftService}=require("../../tools/content-review/admission-draft-service.cjs"),{createAdmissionDraftHandler}=require("../../tools/content-review/admission-draft-http-local.cjs"),{studentFingerprint}=require("../../tools/content-review/ic-transfer.cjs");
  const adm=createAdmissionDraftService({mode:"local-test",verifySession:async t=>t===input.bearer?auth({userId:user,sessionId:session}):null,readHead:async()=>baseSha,readSnapshot:async sha=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(fixture)}),query:pools.writerQuery});
  const ah=createAdmissionDraftHandler({origin,drafts:adm}),aid="77777777-7777-4777-8777-777777777777",selection={index:0,studentDigest:studentFingerprint(fixture.data.ic.students[0]),domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[0]};
  const invokeAdmission=async(path,body)=>{const r=await ah(req("/api/admin/admission/drafts/"+path,body,input.bearer));assert.equal(r.status,200);return (await r.json()).data;};
  const admissionInput={id:aid,expectedVersion:0,baseSha,input:selection};
  assert.equal((await invokeAdmission("save",{raw:JSON.stringify(admissionInput)})).version,1);
  const ar=await Promise.all([2,3].map(domain_id=>invokeAdmission("save",{raw:JSON.stringify({...admissionInput,expectedVersion:1,input:{...selection,domain_id}})})));assert.deepEqual(ar.map(x=>x.status).sort(),["conflict","saved"]);
  const recovered=await invokeAdmission("load",{id:aid});assert.equal(recovered.version,2);assert.equal(recovered.admissionEffective,false);assert.equal(recovered.proposal.proposedFiles["data_ic.json"].students.length,fixture.data.ic.students.length-1);assert.equal(recovered.proposal.proposedFiles["data_researchers.json"].length,fixture.data.researchers.length+1);assert.equal((await invokeAdmission("list",{})).drafts[0].version,2);
  assert.equal((await ah(req("/api/admin/admission/submit",{},input.bearer))).status,404);assert.equal((await ah(req("/api/admin/admission/drafts/list",{},token("aal1")))).status,403);
  await assert.rejects(pools.readerQuery("select lcm_admission_drafts.list($1::uuid,$2::uuid)",[user,session]),/UNCONFIRMED/);
  const {createDraftLifecycle}=require("../../tools/content-review/draft-lifecycle.cjs"),{createLifecycleHandler}=require("../../tools/content-review/draft-lifecycle-http-local.cjs");
  for(const [kind,svc,id,latest,ordinary] of [["editorial",drafts,draftId,3,invokeDraft],["admission",adm,aid,2,invokeAdmission]]){
   const lifecycle=createDraftLifecycle({mode:"local-test",kind,verifySession:async t=>t===input.bearer?auth({userId:user,sessionId:session}):null,readHead:async()=>baseSha,query:pools.writerQuery});
   const h=createLifecycleHandler({kind,origin,drafts:svc,lifecycle}),prefix=kind==="admission"?"/api/admin/admission/drafts/":"/api/admin/drafts/";
   const call=async(op,body)=>{const r=await h(req(prefix+op,body,input.bearer));assert.equal(r.status,200);return (await r.json()).data;};
   const archive=(archived,expectedRevision,expectedVersion=latest)=>call("archive",{raw:JSON.stringify({id,archived,expectedRevision,expectedVersion})});
   const initial=await call("catalog",{});assert.equal(initial.drafts[0].archived,false);assert.equal(initial.drafts[0].lifecycleRevision,0);
   const history=await call("history",{id});assert.equal(history.versions.length,latest);assert.deepEqual(history.events,[]);assert(history.versions.every(x=>!Object.hasOwn(x,"content")));
   const historical=await call("inspect",{raw:JSON.stringify({id,version:1})});assert.equal(historical.version,1);assert.equal(historical.readOnly,true);if(kind==="admission")assert.equal(historical.proposal.history.admittedResearcher.domain_id,2);else assert.equal(historical.content,input.content);
   assert.equal((await archive(true,0,latest-1)).status,"conflict");
   const race=await Promise.all([archive(true,0),archive(true,0)]);assert.deepEqual(race.map(x=>x.status).sort(),["changed","conflict"]);
   assert.equal((await ordinary("list",{})).drafts.length,0);assert.equal((await ordinary("load",{id})).status,"not_found");
   const blocked=kind==="admission"?await svc.save({...admissionInput,bearer:input.bearer,expectedVersion:latest}):await svc.save({...input,expectedVersion:latest});assert.equal(blocked.status,"archived");
   assert.equal((await call("catalog",{})).drafts[0].archived,true);assert.equal((await call("inspect",{raw:JSON.stringify({id,version:1})})).status,"found");
   assert.equal((await archive(false,1)).status,"changed");assert.equal((await archive(true,0)).status,"conflict");assert.equal((await archive(false,2)).status,"unchanged");
   const final=await call("history",{id});assert.equal(final.versions.length,latest);assert.equal(final.lifecycleRevision,2);assert.deepEqual(final.events.map(x=>x.archived),[false,true]);assert.equal((await ordinary("load",{id})).version,latest);
   assert.equal((await h(req(prefix+"catalog",{},token("aal1")))).status,403);assert.equal((await h(req(prefix+"delete",{id},input.bearer))).status,404);assert.equal((await h(req(prefix+"archive",{raw:JSON.stringify({id,archived:true,expectedRevision:2,expectedVersion:latest,actorId:user})},input.bearer))).status,400);
  }
  const {createReviewQueue}=require("../../tools/content-review/review-queue.cjs"),{createReviewQueueHandler}=require("../../tools/content-review/review-queue-http-local.cjs");
  const reviewer="44444444-4444-4444-8444-444444444444",reviewSession="55555555-5555-4555-8555-555555555555",reviewToken="synthetic.reviewer.token";
  const queue=createReviewQueue({mode:"local-test",verifySession:async t=>t===input.bearer?auth({userId:user,sessionId:session}):t===reviewToken?auth({userId:reviewer,sessionId:reviewSession}):null,readHead:async()=>baseSha,readSnapshot:async sha=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(fixture)}),query:pools.writerQuery});
  const queueHttp=createReviewQueueHandler({queue,origin}),qcall=async(op,body,t=input.bearer)=>{const r=await queueHttp(req("/api/admin/review-queue/"+op,body,t));assert.equal(r.status,200);return (await r.json()).data;};
  for(const [kind,svc,did,version,qid] of [["editorial",drafts,draftId,3,"88888888-8888-4888-8888-888888888888"],["admission",adm,aid,2,"99999999-9999-4999-8999-999999999999"]]){
   const v=await svc.inspectVersion({bearer:input.bearer,id:did,version}),payload={id:qid,kind,draftId:did,version,lifecycleRevision:2,baseSha,contentDigest:v.contentDigest};
   const send=x=>qcall("submit",{raw:JSON.stringify(x)});
   assert.equal((await send({...payload,lifecycleRevision:0})).status,"conflict");
   const r=await send(payload);assert.equal(r.status,"submitted");assert.equal(r.reviewerId,reviewer);assert.equal(r.executionEnabled,false);
   assert.equal((await send(payload)).status,"duplicate");
   const viewed=await qcall("inspect",{id:qid},reviewToken);assert.equal(viewed.relationship,"reviewer");assert.equal(viewed.readOnly,true);assert.equal(viewed.inspection.version,version);assert.equal(viewed.approvalRecorded,false);
   if(kind==="editorial")assert.equal(viewed.inspection.content,input.content);else assert.equal(viewed.inspection.proposal.admissionEffective,false);
  }
  assert.equal((await qcall("list",{},reviewToken)).submissions.length,2);
  assert.equal((await qcall("list",{})).submissions.length,2);
  assert.equal((await queueHttp(req("/api/admin/review-queue/approve",{},reviewToken))).status,404);
  assert.equal((await queueHttp(req("/api/admin/review-queue/list",{},token("aal1")))).status,403);
  const {createReviewDecisions}=require("../../tools/content-review/review-decisions.cjs"),{createReviewDecisionHandler}=require("../../tools/content-review/review-decisions-http-local.cjs");
  let reviewHead=baseSha;
  const decisions=createReviewDecisions({mode:"local-test",verifySession:async t=>t===input.bearer?auth({userId:user,sessionId:session}):t===reviewToken?auth({userId:reviewer,sessionId:reviewSession}):null,readHead:async()=>reviewHead,readSnapshot:async sha=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(fixture)}),query:pools.writerQuery});
  const dh=createReviewDecisionHandler({decisions,origin}),dreq=(op,body,t=reviewToken)=>dh(req("/api/admin/review-decisions/"+op,body,t)),dcall=async(op,body,t=reviewToken)=>{const r=await dreq(op,body,t);assert.equal(r.status,200);return (await r.json()).data;};
  const q1="88888888-8888-4888-8888-888888888888",q2="99999999-9999-4999-8999-999999999999",dec1="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",dec2="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  assert.equal((await dcall("status",{id:q1},input.bearer)).status,"pending");
  assert.equal((await dreq("preview",{id:q1},input.bearer)).status,403);
  const prev=await dcall("preview",{id:q1});assert.equal(prev.status,"ready");
  const body={id:q1,decisionId:dec1,decision:"approve",reasonCode:"verified_content",approvedEvidenceHash:prev.evidenceHash};
  const rec=x=>({raw:JSON.stringify(x)});
  assert.equal((await dreq("record",rec(body),input.bearer)).status,403);
  assert.equal((await dreq("record",rec({...body,reasonCode:"changes_required"}))).status,400);
  assert.equal((await dreq("record",rec({...body,approvedEvidenceHash:"0".repeat(64)}))).status,409);
  reviewHead="d".repeat(40);assert.equal((await dreq("record",rec(body))).status,409);reviewHead=baseSha;
  const dr=await Promise.all([dcall("record",rec(body)),dcall("record",rec({...body,decisionId:dec2}))]);assert.deepEqual(dr.map(x=>x.status).sort(),["conflict","decided"]);
  const stored=await dcall("status",{id:q1},input.bearer);assert.equal(stored.approvalRecorded,true);assert.equal(stored.executionEnabled,false);assert.equal(stored.requiresSeparateExecutionAuthorization,true);
  const p2=await dcall("preview",{id:q2});const returned=await dcall("record",rec({id:q2,decisionId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",decision:"return",reasonCode:"changes_required",approvedEvidenceHash:p2.evidenceHash}));assert.equal(returned.decision,"return");assert.equal(returned.approvalRecorded,false);
  assert.equal((await dreq("execute",{id:q1})).status,404);assert.equal((await dreq("record",rec({...body,actorId:reviewer}))).status,400);
  await assert.rejects(pools.writerQuery("select * from lcm_review_queue.decisions",[]),/UNCONFIRMED/);
  // Use the second synthetic identity as a separate draft owner, outside the browser author's catalog.
  await require("./recovery-race.cjs")(pools,[reviewer,reviewSession],[user,session]);
  let calls=0;
  runtime=await createLocalRuntime({database:db,origin,clock,httpLimits:{bodyTimeoutMs:1000,maxConcurrent:2},
   authFixture:async()=>new Response(JSON.stringify({id:user,is_anonymous:false})),
   githubFixture:async(url,opt)=>{calls++;
    if(opt.method==="POST"){assert.equal(url,"https://api.github.com/app/installations/7/access_tokens");const {permissions}=JSON.parse(opt.body);assert.equal(permissions.contents,"read");return new Response(JSON.stringify({token:"ghs_synthetic_local",expires_at:new Date(clock()+3600000).toISOString(),permissions,repositories:[{id:1489289295,full_name:"guigrigoli-design/lcm-content-sandbox"}]}),{status:201});}
    assert.equal(opt.method,"GET");const prefix="https://api.github.com/repos/guigrigoli-design/lcm-content-sandbox";
    if(url===prefix+"/git/ref/heads/main")return new Response(JSON.stringify({ref:"refs/heads/main",object:{type:"commit",sha:baseSha}}));
    if(url===prefix+"/git/ref/heads/expanded-review/"+digest)return new Response("{}",{status:404});
    if(url.startsWith(prefix+"/pulls?"))return new Response("[]");
    throw Error("unexpected fixture route");
   }});
  const r=await runtime.handle(req("/api/admin/reconcile",{digest}));assert.equal(r.status,200);
  const data=(await r.json()).data;assert.equal(data.status,"NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT");assert.equal(data.mayRetry,false);
  const before=calls;
  assert.equal((await runtime.handle(req("/api/admin/submit",{}))).status,403);
  assert.equal((await runtime.handle(req("/api/admin/reconcile",{digest},token("aal1")))).status,403);
  assert.equal(calls,before);
 }finally{try{if(runtime)await runtime.close();}finally{await pools.close();}}
});

require("./preview-pg.cjs");
require("./increment-pg.cjs");
