"use strict";
// Child process for the disposable browser job. No hosted credentials or public listener.
const env=process.env;
if(!process.send||env.GITHUB_REPOSITORY!=="guigrigoli-design/lcm-content-sandbox"||
  env.GITHUB_REPOSITORY_ID!=="1489289295"||env.PGHOST!=="127.0.0.1"||
  env.PGDATABASE!=="lcm_local_ci"||env.LCM_DISPOSABLE_BROWSER_DB!=="yes")throw Error("DISPOSABLE_CI_ONLY");
const {createHash}=require("node:crypto");
const {createLocalPools}=require("../../tools/content-review/local-pools.cjs");
const {harness}=require("../fixtures/editorial-simulation.cjs");
const {serveCentral}=require("../../tools/admin-center/serve-executor-local.cjs");
const {createSession}=require("../../tools/admin-center/central-console-local.cjs");
const {createProjectedEditor}=require("../../tools/admin-center/projected-editor-local.cjs");
const {catalogs}=require("../../tools/content-review/editorial-catalogs.cjs");
const {PATHS}=require("../../tools/content-review/expanded-gate.cjs");
const fixture=require("../../tools/admin-center/fixtures.js");
const plan=require("../../tools/content-review/institutional-read-plan.json");
const pools=createLocalPools({Pool:require("pg").Pool,host:"127.0.0.1",port:5432,database:"lcm_local_ci",
  credentials:Object.fromEntries(["authorizer","writer","reader","decider"].map(k=>[k,
    {user:"lcm_login_"+k,password:"synthetic-password-"+k}])),
  limits:{max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:10000,statementTimeoutMs:1000,lockTimeoutMs:500,queryTimeoutMs:3000}});
let server,sim,grant,checkEvent,transfer,enableTransfer,advance,report;
async function start({dir,identities,first}){
  const f=harness(dir,pools.writerQuery),{actors}=f;
  for(const role of ["executor","manager","reconciler"])actors[role].userId=identities[role];
  sim=f.open();
  if(first)for(const path of ["data_news.json","data_events.json"])await f.appoint(sim,path);
  if(first){
    const starts=Date.now();
    for(const [path,[bucket]] of Object.entries(catalogs)){
      if(PATHS[path]!==bucket)throw Error("INVALID_BASELINE");
      await sim.governance.appoint({bearer:"manager",subjectId:actors.reviewer.userId,role:"approve",path,starts,ends:starts+300000});
    }
  }
  const mode="local-test",readHead=async()=>f.head;
  const config={mode,verifySession:async key=>actors[key],readHead,query:pools.writerQuery,
    readSnapshot:async()=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,
      repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha:f.head,...structuredClone(fixture)})};
  const {createReviewQueue}=require("../../tools/content-review/review-queue.cjs");
  const {createReviewDecisions}=require("../../tools/content-review/review-decisions.cjs");
  async function load(snapshot){
    const pinned={...config,readHead:async()=>snapshot.sha,readSnapshot:async()=>structuredClone(snapshot)};
    const archive=createReviewQueue(pinned),decisions=createReviewDecisions(pinned);
    const records=[];
    for(const q of (await archive.list({bearer:"author"})).submissions){
      if(q.kind!=="admission"||q.relationship!=="author"||q.stale)continue;
      const d=await decisions.status({bearer:"author",id:q.id});
      if(d.status!=="pending"&&d.decision!=="approve")continue;
      const v=await archive.inspect({bearer:"author",id:q.id});
      if(v.status!=="found"||d.stale||v.relationship!=="author"||v.baseSha!==snapshot.sha)throw Error("INVALID_ARCHIVE");
      const {input,proposal}=v.inspection;
      records.push({id:q.id,baseSha:q.baseSha,version:q.version,status:d.status==="pending"?"pending":"approved",
        saved:d.decidedAt||q.submittedAt,evidenceHash:d.evidenceHash,input,proposedFiles:proposal.proposedFiles,
        name:proposal.history.student.name});
    }
    return records;
  }
  const {restoreSequence}=require("../../tools/content-review/admission-sequence-local.cjs");
  async function reconstruct(){
    const parents=[];
    const result=await restoreSequence({mode,directory:dir,initial:await config.readSnapshot(),
      load:s=>{parents.push(s);return load(s);}});
    return {...result,parents};
  }
  let state=await reconstruct(),busy=0,updating=false,unavailable=false;
  const sequence={
    get snapshot(){return state.snapshot;},
    get history(){return state.history;},
    get suggestions(){return state.suggestions;}
  };
  const projection=()=>{
    if(unavailable||updating)throw Error("REFRESH_REQUIRED");
    return state;
  };
  const admissionConfig={...config,readHead:async()=>state.snapshot.sha,readSnapshot:async()=>structuredClone(state.snapshot)};
  const admissionQueue=createReviewQueue(admissionConfig),admissionDecisions=createReviewDecisions(admissionConfig);
  report=()=>({count:state.history.length,students:state.snapshot.data.ic.students.length,
    researchers:state.snapshot.data.researchers.map(r=>[r.name,r.domain_id]),revision:state.snapshot.sha});
  function services(s){
    const pinned={...config,readHead:async()=>s.sha,readSnapshot:async()=>structuredClone(s)};
    return {...pinned,baseline:file=>s.data[PATHS[file]],
      drafts:require("../../tools/content-review/draft-service.cjs").createDraftService(pinned),
      lifecycle:require("../../tools/content-review/draft-lifecycle.cjs").createDraftLifecycle({...pinned,kind:"editorial"}),
      queue:createReviewQueue(pinned),decisions:createReviewDecisions(pinned)};
  }
  const baseline=file=>fixture.data[PATHS[file]];
  const assignment=async path=>{
    const rows=await sim.governance.audit({bearer:"manager"},actors.manager),now=Date.now();
    const subject=createHash("sha256").update(JSON.stringify(actors.reviewer.userId)).digest("hex");
    return rows.find(a=>a.path===path&&a.role==="approve"&&a.subject===subject&&a.starts<=now&&now<a.ends&&a.revoked===null)?.id;
  };
  const profiles={};
  function register(role,handler,admission){
    const send=createSession({mode,actor:()=>actors[role],role,handler,admission});
    profiles[role]=async cmd=>{
      if(updating||unavailable)throw Error("REFRESH_REQUIRED");
      busy++;
      try{return await send(cmd);}finally{busy--;}
    };
  }
  const admissions=require("../../tools/content-review/admission-draft-service.cjs").createAdmissionDraftService(admissionConfig);
  const admissionLife=require("../../tools/content-review/draft-lifecycle.cjs").createDraftLifecycle({...admissionConfig,kind:"admission"});
  for(const bearer of ["author","reviewer"]){
    register(bearer,createProjectedEditor({mode,bearer,projection,services,assignment}),
      require("../../tools/admin-center/central-admission-local.cjs").createAdmission({
        ...admissionConfig,bearer,assignment,queue:admissionQueue,decisions:admissionDecisions,
        sequence,drafts:admissions,lifecycle:admissionLife}));
  }
  register("manager",require("../../tools/admin-center/governance-console-local.cjs").createConsole({
    mode,api:sim.governance,bearer:"manager",manager:actors.manager,
    people:["reviewer","executor","reconciler"].map((k,i)=>({userId:actors[k].userId,label:"Perfil de teste "+(i+1)}))}));
  let execute,reconcile;
  for(const role of ["executor","reconciler"])register(role,async cmd=>{
    const handler=role==="executor"?execute:reconcile;
    if(handler)return handler(cmd);
    if(cmd.action==="list")return {items:[]};
    if(cmd.action==="logout")return {closed:true};
    throw Error("FORBIDDEN");
  });
  // Read-only evidence check for the parent process. Never exposed to the web console.
  checkEvent=async()=>{
    const assert=require("node:assert/strict");
    const {queue,decisions}=services(await config.readSnapshot());
    const {submissions}=await queue.list({bearer:"author"});
    const events=[];
    for(const item of submissions){
      if(item.kind!=="editorial"||item.stale||item.version!==2||item.relationship!=="author")continue;
      const view=await queue.inspect({bearer:"author",id:item.id});
      if(view.inspection.path==="data_events.json")events.push(item);
    }
    assert.equal(events.length,1);
    const [latest]=events;
    const previous=submissions.filter(q=>q.kind==="editorial"&&q.draftId===latest.draftId&&q.version===1);
    assert.equal(previous.length,1);
    const before=await decisions.status({bearer:"reviewer",id:previous[0].id});
    const after=await decisions.status({bearer:"reviewer",id:latest.id});
    assert.equal(before.decision,"return");assert.equal(after.decision,"approve");
    assert.notEqual(before.evidenceHash,after.evidenceHash);
    await assert.rejects(sim.preview({id:previous[0].id,bearer:"reviewer"}),/REVIEW_NOT_APPROVED/);
    const plan=await sim.preview({id:latest.id,bearer:"reviewer"});
    assert.equal(plan.review.evidenceHash,after.evidenceHash);
    assert.equal(plan.review.contentDigest,latest.contentDigest);
    assert.equal(plan.review.version,2);
    assert.equal(plan.published,false);
    await assert.rejects(sim.executorView({id:latest.id,bearer:"executor"}),/FORBIDDEN/);
    return latest.id;
  };
  // The browser cannot request this separate authorization. Only the parent test selects the exact inspected submission.
  grant=async id=>{
    if(execute)throw Error("ALREADY_GRANTED");
    const preview=await sim.preview({id,bearer:"reviewer"});
    await sim.governance.confirmApproval({id,digest:preview.digest,bearer:"reviewer"});
    f.permissions.set(id,preview);
    execute=require("../../tools/admin-center/executor-console-local.cjs").createExecutorConsole({
      mode,sim,bearer:"executor",assigned:[id],baseline:(file,sha)=>sha===f.head?baseline(file):null,
      labels:id=>id===actors.author.userId?"Autor de teste":"Revisor de teste"});
    reconcile=require("../../tools/admin-center/reconciliation-console-local.cjs").createConsole({
      mode,sim,bearer:"reconciler",assigned:[preview.digest]});
  };
  // The test controller alone can bind a reviewed migration to this executor.
  // A restarted server needs the original digest before exposing the journal again.
  enableTransfer=async expected=>{
    if(execute||transfer)throw Error("ALREADY_GRANTED");
    const queue=admissionQueue,decisions=admissionDecisions,approved=[];
    for(const q of (await queue.list({bearer:"author"})).submissions){
      if(q.kind!=="admission"||q.relationship!=="author"||q.stale)continue;
      const d=await decisions.status({bearer:"reviewer",id:q.id});
      if(d.decision==="approve"&&!d.stale)approved.push(q.id);
    }
    if(approved.length!==1)throw Error("AMBIGUOUS");
    const [id]=approved;
    let target,advancing=false;
    transfer=require("../../tools/content-review/admission-simulation-local.cjs").createAdmissionSimulation({
      ...admissionConfig,queue,decisions,lifecycle:admissionLife,assignment,
      authorize:g=>{
        if(g.action==="advanceAdmission"&&!advancing)return false;
        const subject=actors[g.action==="simulateAdmission"?"executor":"reconciler"];
        return target?.id===g.id&&target.digest===g.digest&&target.decisionId===g.decisionId&&
          g.userId===subject.userId&&g.sessionId===subject.sessionId;
      }
    },dir);
    const plan=await transfer.preview({id,bearer:"reviewer"});
    if(expected!==undefined&&plan.digest!==expected)throw Error("CHANGED");
    const input={id,bearer:"executor",digest:plan.digest};
    if(await transfer.view(input).then(()=>true,()=>false))throw Error("IMPLICIT_AUTHORIZATION");
    target=plan;
    const {createConsole}=require("../../tools/admin-center/admission-executor-local.cjs");
    execute=createConsole({mode,sim:transfer,...input});
    reconcile=createConsole({mode,sim:transfer,...input,bearer:"reconciler"});
    advance=async digest=>{
      if(updating||busy||unavailable||digest!==target.digest)throw Error("CHANGED");
      updating=advancing=true;
      try{
        const sha=await transfer.advance({...input,bearer:"reconciler"});
        unavailable=true;
        const next=await reconstruct();
        if(next.snapshot.sha!==sha)throw Error("STALE_BASE");
        state=next;
        transfer.close();
        transfer=execute=reconcile=advance=undefined;
        unavailable=false;
        return sha;
      }
      finally{updating=advancing=false;}
    };
    return plan.digest;
  };
  server=await serveCentral(profiles);
  process.send({origin:server.origin,keys:server.keys});
}
async function close(){await server?.close();transfer?.close();sim?.close();await pools.close();process.exit(0);}
process.on("disconnect",close);
process.on("message",async msg=>{
  try{
    if(msg.action==="stop")return await close();
    if(msg.action==="start"&&!server)return await start(msg);
    if(msg.action==="advance"&&server){process.send({revision:await advance(msg.digest)});return;}
    if(msg.action==="report"&&server){process.send(report());return;}
    if(msg.action==="migration"&&server){process.send({digest:await enableTransfer(msg.digest)});return;}
    if(msg.action==="checkEvent"&&server){process.send({id:await checkEvent()});return;}
    if(msg.action==="grant"&&server){await grant(msg.id);process.send({ok:true});return;}
    throw Error("INVALID");
  }catch{process.send({failed:true});}
});
