"use strict";
// Isolated implementation. No default transport, credential issuer, hosted endpoint or journal.
const {createHash}=require("node:crypto");
const {validToken}=require("./github-app.cjs");
const {validate}=require("../../js/content-safety.js");
const REPO="guigrigoli-design/lcm-content-sandbox",API="https://api.github.com/repos/"+REPO;
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/,UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const paths=new Map(Object.entries(require("./expanded-gate.cjs").PATHS));
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const branch=digest=>{if(typeof digest!=="string"||!DIGEST.test(digest))fail("INVALID_DIGEST");return "expanded-review/"+digest;};
function checkPlan(p){
 if(!p||p.kind!=="expanded-execution-candidate-v1"||p.repository!==REPO||p.baseBranch!=="main"||p.requiresHumanReview!==true||!paths.has(p.path)||typeof p.baseSha!=="string"||!SHA.test(p.baseSha)||typeof p.content!=="string"||Buffer.byteLength(p.content,"utf8")>262144||typeof p.actorId!=="string"||!UUID.test(p.actorId))fail("INVALID_PLAN");
 let rows;try{rows=JSON.parse(p.content);}catch{fail("INVALID_PLAN");}
 if(!validate(paths.get(p.path),rows))fail("INVALID_PLAN");
 const digest=createHash("sha256").update(JSON.stringify({kind:"expanded-review-candidate-v1",path:p.path,baseSha:p.baseSha,content:p.content,actorId:p.actorId})).digest("hex");
 if(digest!==p.digest)fail("INVALID_PLAN");
 return p;
}
function actor(a){
 if(!a||a.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))fail("FORBIDDEN");
 return {userId:a.userId,sessionId:a.sessionId};
}
function createGithubWriter({request,installationToken}){
 if(typeof request!=="function"||!validToken(installationToken))throw Error("Explicit trusted transport and installation token required");
 request=require("./expanded-boundary.cjs").restrictTransport(request,{allowWrite:true});
 async function call(method,route,body){
  const r=await request(API+route,{method,headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-content-review","Content-Type":"application/json",Authorization:"Bearer "+installationToken},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok||!r.body)fail("GITHUB_OPERATION_UNCONFIRMED");
  const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){void reader.cancel().catch(()=>{});fail("GITHUB_OPERATION_UNCONFIRMED");}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}finally{reader.releaseLock();}
 }
 return Object.freeze({
  async baseTree(plan){const p=checkPlan(plan),r=await call("GET","/git/commits/"+p.baseSha);if(r.sha!==p.baseSha||!SHA.test(r.tree?.sha||""))fail("INVALID_BASE_TREE");return r.tree.sha;},
  async createTree(plan,baseTree){const p=checkPlan(plan);if(typeof baseTree!=="string"||!SHA.test(baseTree))fail("INVALID_BASE_TREE");const r=await call("POST","/git/trees",{base_tree:baseTree,tree:[{path:p.path,mode:"100644",type:"blob",content:p.content}]});if(!SHA.test(r.sha||""))fail("GITHUB_OPERATION_UNCONFIRMED");return r.sha;},
  async createCommit(plan,tree){const p=checkPlan(plan);if(typeof tree!=="string"||!SHA.test(tree))fail("INVALID_TREE");const r=await call("POST","/git/commits",{message:"LCM expanded review "+p.digest,tree,parents:[p.baseSha]});if(!SHA.test(r.sha||"")||r.tree?.sha!==tree||r.parents?.length!==1||r.parents[0].sha!==p.baseSha)fail("GITHUB_OPERATION_UNCONFIRMED");return r.sha;},
  async createRef(plan,commit){const p=checkPlan(plan),ref="refs/heads/"+branch(p.digest);if(typeof commit!=="string"||!SHA.test(commit))fail("INVALID_COMMIT");const r=await call("POST","/git/refs",{ref,sha:commit});if(r.ref!==ref||r.object?.sha!==commit||r.object?.type!=="commit")fail("GITHUB_OPERATION_UNCONFIRMED");return ref;},
  async createDraftPR(plan,commit){const p=checkPlan(plan),head=branch(p.digest);if(typeof commit!=="string"||!SHA.test(commit))fail("INVALID_COMMIT");const r=await call("POST","/pulls",{title:"LCM — proposta de conteúdo para revisão",head,base:"main",draft:true,body:"Proposta validada para revisão humana.\nDigest: "+p.digest+"\nBase: "+p.baseSha+"\nArquivo: "+p.path+"\nNenhuma promoção autorizada.",maintainer_can_modify:false});
   if(!Number.isSafeInteger(r.number)||r.number<1||r.draft!==true||r.state!=="open"||r.head?.ref!==head||r.head?.sha!==commit||r.head?.repo?.full_name!==REPO||r.base?.ref!=="main"||r.base?.sha!==p.baseSha||r.base?.repo?.full_name!==REPO)fail("GITHUB_OPERATION_UNCONFIRMED");
   return r.number;
  }
 });
}
// Not a hosted service: all adapters must be supplied by trusted server code.
// A completed rehearsal is consumed by a distinct, atomic execution reservation.
function createExpandedSubmission({prepare,verifySession,readHead,journal,github}){
 if(typeof prepare!=="function"||typeof verifySession!=="function"||typeof readHead!=="function"||typeof journal?.reserve!=="function"||typeof journal?.record!=="function"||!["baseTree","createTree","createCommit","createRef","createDraftPR"].every(k=>typeof github?.[k]==="function"))throw Error("Trusted dependencies required");
 return async function submit({bearer,raw,approvedDigest,confirmedManifestDigest}){
  if(typeof approvedDigest!=="string"||!DIGEST.test(approvedDigest)||typeof confirmedManifestDigest!=="string"||!DIGEST.test(confirmedManifestDigest)||typeof bearer!=="string"||!bearer||bearer.length>16384)fail("INVALID_APPROVAL");
  const who=actor(await verifySession(bearer)),p=await prepare({bearer,raw});
  if(!p||p.kind!=="expanded-review-candidate-v1"||p.repository!==REPO||p.writeEnabled!==false||p.requiresHumanReview!==true||p.actorId!==who.userId||p.digest!==approvedDigest)fail("INVALID_APPROVAL");
  const plan=checkPlan({kind:"expanded-execution-candidate-v1",repository:REPO,baseBranch:"main",baseSha:p.baseSha,path:p.path,content:JSON.stringify(p.proposedData,null,2)+"\n",digest:p.digest,actorId:who.userId,requiresHumanReview:true});
  const manifest={kind:"expanded-write-intent-rehearsal-v1",repository:REPO,baseSha:plan.baseSha,path:plan.path,candidateDigest:plan.digest,contentDigest:createHash("sha256").update(plan.content).digest("hex"),operations:["read-base-tree","prepare-single-file-tree","prepare-commit","prepare-review-ref","prepare-draft-pr"],remoteEffects:false,requiresHumanReview:true,writeEnabled:false};
  if(createHash("sha256").update(JSON.stringify(manifest)).digest("hex")!==confirmedManifestDigest)fail("INVALID_MANIFEST");
  const check=async()=>{const now=actor(await verifySession(bearer));if(now.userId!==who.userId||now.sessionId!==who.sessionId)fail("FORBIDDEN");if(await readHead()!==plan.baseSha)fail("STALE_BASE");};
  await check();const baseTree=await github.baseTree(plan);await check();
  if(await journal.reserve({digest:plan.digest,actorId:who.userId,sessionId:who.sessionId,baseSha:plan.baseSha,path:plan.path,branch:branch(plan.digest),manifestDigest:confirmedManifestDigest})!==true)fail("REHEARSAL_MISSING_OR_DUPLICATE");
  let stage="tree",known={};
  const record=async(state)=>{if(await journal.record({digest:plan.digest,state,...known})!==true)fail("JOURNAL_UNAVAILABLE");};
  const effect=async(name,fn,key)=>{stage=name;await record("before_"+name);await check();known={...known,[key]:await fn()};await record("after_"+name);};
  try{
   await effect("tree",()=>github.createTree(plan,baseTree),"treeSha");
   await effect("commit",()=>github.createCommit(plan,known.treeSha),"commitSha");
   await effect("ref",()=>github.createRef(plan,known.commitSha),"ref");
   await effect("pr",()=>github.createDraftPR(plan,known.commitSha),"prNumber");
   stage="complete";await check();await record("completed");
   return {kind:"expanded-draft-pr-created",digest:plan.digest,branch:branch(plan.digest),commitSha:known.commitSha,prNumber:known.prNumber,requiresHumanReview:true};
  }catch{
   try{await record("reconciliation_required_"+stage);}catch{}
   fail("RECONCILIATION_REQUIRED");
  }
 };
}
module.exports={createGithubWriter,createExpandedSubmission};
