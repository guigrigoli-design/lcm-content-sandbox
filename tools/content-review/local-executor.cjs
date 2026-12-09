"use strict";
const {isDeepStrictEqual:same}=require("node:util");
const {createAuthAdapter,createGithubReader}=require("./local-adapters.cjs");
const {createReviewGate}=require("./gate.cjs");
const {createPostgresJournal}=require("./journal.cjs");
const {createAppSubmission}=require("./app-submission.cjs");
const fixture=require("../../tests/fixtures/content-sandbox.json");
const {REPO,REPO_ID}=require("./sandbox-boundary.cjs");
const DIGEST=/^[a-f0-9]{64}$/;
const AUTH="http://127.0.0.1:54321";
const fail=code=>{throw Error(code);};
const paths=Object.freeze({news:"data_news.json",events:"data_events.json"});
function restrictLocalAuth(request){
 if(typeof request!=="function")fail("LOCAL_TRANSPORT_REQUIRED");
 return async (input,init={})=>{
  const url=new URL(typeof input==="string"||input instanceof URL?input:input.url);
  const method=(init.method||input?.method||"GET").toUpperCase();
  const routes={
   "/auth/v1/user":["GET"],
   "/auth/v1/.well-known/jwks.json":["GET"],
   "/rest/v1/rpc/lcm_access_context":["POST","GET"],
   "/rest/v1/rpc/lcm_admin_session_valid":["POST","GET"]
  };
  if(url.origin!==AUTH||url.username||url.password||url.hash||!Object.hasOwn(routes,url.pathname)||!routes[url.pathname].includes(method))fail("LOCAL_AUTH_DESTINATION_DENIED");
  return request(input,{...init,method,redirect:"error",signal:AbortSignal.timeout(15000)});
 };
}
// The connection factory is a trusted local bootstrap dependency, not request-controlled.
// Its connection must be dedicated, not a pool or transaction proxy.
async function openLocalJournal(connect){
 if(typeof connect!=="function")fail("LOCAL_JOURNAL_REQUIRED");
 const db=await connect(Object.freeze({host:"127.0.0.1",port:5432,database:"lcm_sandbox",user:"lcm_sandbox_writer_login"}));
 if(typeof db?.query!=="function"||typeof db?.close!=="function")fail("LOCAL_JOURNAL_REQUIRED");
 try{
  const r=await db.query("select current_database() = 'lcm_sandbox' and session_user = 'lcm_sandbox_writer_login' and current_user = session_user and inet_server_addr() = '127.0.0.1'::inet and pg_has_role(session_user,'lcm_journal_writer','MEMBER') and not pg_has_role(session_user,'lcm_journal_reader','MEMBER') and not pg_has_role(session_user,'lcm_journal_decider','MEMBER') and not exists (select 1 from pg_roles where rolname=session_user and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)) as ok",[]);
  if(r?.rows?.length!==1||r.rows[0].ok!==true)fail("LOCAL_JOURNAL_IDENTITY_DENIED");
  return {journal:createPostgresJournal({query:(sql,args)=>db.query(sql,args)}),close:()=>db.close()};
 }catch{try{await db.close();}catch{}fail("LOCAL_JOURNAL_UNCONFIRMED");}
}
function createLocalExecutor({auth,githubRequest,localRequest,connect,app,loadAppKey,enableDraftWrites=false}={}){
 if(!auth||auth.url!==AUTH)fail("LOCAL_AUTH_DESTINATION_DENIED");
 const verifySession=createAuthAdapter({...auth,localFetch:restrictLocalAuth(localRequest)});
 const reader=createGithubReader({request:githubRequest});
 const snapshot=async path=>{
  const s=await reader.readSnapshot(path),type=Object.keys(paths).find(k=>paths[k]===path);
  if(!type||!same(s.rows,fixture[type])||!same(s.assets,fixture.assets))fail("SYNTHETIC_BASELINE_REQUIRED");
  return s;
 };
 const gate=createReviewGate({verifySession,readSnapshot:snapshot,readHead:reader.readHead});
 async function prepareInput({bearer,type}={}){
  if(typeof type!=="string"||!Object.hasOwn(paths,type))fail("INVALID_SYNTHETIC_TYPE");
  // Auth precedes any remote read. Never emulate AAL2 with a local username.
  const a=await verifySession(bearer);if(!a)fail("FORBIDDEN");
  const s=await snapshot(paths[type]),rows=JSON.parse(JSON.stringify(s.rows));
  rows[0].title.pt+=" — homologação local";
  const raw=JSON.stringify({path:paths[type],baseSha:s.sha,content:JSON.stringify(rows)});
  const plan=await gate.prepare({bearer,raw});
  const b=await verifySession(bearer);
  if(!b||b.userId!==a.userId||b.sessionId!==a.sessionId||plan.actorId!==a.userId)fail("FORBIDDEN");
  return {raw,plan,actor:b};
 }
 const summary=p=>Object.freeze({repository:REPO,repositoryId:REPO_ID,baseSha:p.baseSha,path:p.path,digest:p.digest,content:p.content,changes:p.changes,requiresHumanReview:true});
 async function preview(input){try{return summary((await prepareInput(input)).plan);}catch{fail("PREVIEW_DENIED");}}
 async function submit(input={}){
  if(enableDraftWrites!==true||input.confirmation!=="SANDBOX_DRAFT_ONLY"||typeof input.approvedDigest!=="string"||!DIGEST.test(input.approvedDigest)||typeof loadAppKey!=="function")fail("DRAFT_WRITE_DISABLED");
  let db;
  try{
   const {plan,raw,actor}=await prepareInput(input);
   if(plan.digest!==input.approvedDigest)fail("STALE_APPROVAL");
   db=await openLocalJournal(connect);
   // The key is loaded only after fresh authorization, explicit digest and database preflight.
   const now=await verifySession(input.bearer);
   if(!now||now.userId!==actor.userId||now.sessionId!==actor.sessionId||await reader.readHead()!==plan.baseSha)fail("STALE_APPROVAL");
   const privateKey=await loadAppKey();
   const submitter=createAppSubmission({app:{clientId:app?.clientId,installationId:app?.installationId,privateKey,request:githubRequest},prepare:gate.prepare,verifySession:async token=>{
    const a=await verifySession(token);
    return a&&a.userId===actor.userId&&a.sessionId===actor.sessionId?a:null;
   },readHead:reader.readHead,journal:db.journal});
   return await submitter({bearer:input.bearer,raw,approvedDigest:input.approvedDigest});
  }catch(e){
   // Do not expose upstream errors, SQL connection data, bearer, key or token.
   if(e?.code==="RECONCILIATION_REQUIRED")fail("RECONCILIATION_REQUIRED");
   fail("SUBMISSION_UNCONFIRMED_STOP");
  }finally{if(db)try{await db.close();}catch{/* no retry */}}
 }
 return Object.freeze({preview,submit});
}
module.exports={createLocalExecutor,restrictLocalAuth,openLocalJournal};
