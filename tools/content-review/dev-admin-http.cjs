"use strict";
// DEV preparation only. No persistence, remote writer, journal, listener or deployment.
// This boundary expects a trusted, cookie-free request; the hosted edge adapter is separate.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {createAdminHandler}=require("./admin-http.cjs"),{verifyActor}=require("./gate.cjs"),{createExpandedReviewGate}=require("./expanded-gate.cjs"),{createTransferGate}=require("./ic-transfer.cjs");
const {openSnapshot}=require("./dev-prepared-snapshot.cjs"),{createDevSessionVerifier}=require("./dev-session-verifier.cjs"),P=require("./institutional-read-plan.json");
const allowed=new Set(["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare"]);
const DEV_ORIGIN="https://lcm-eceme-dev.guigrigoli.workers.dev",AUTH_ORIGIN="https://myfgimscxvczmkhxunij.supabase.co";
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const fail=code=>{const e=Error(code);e.code=code;throw e;};
const hash=o=>createHash("sha256").update(JSON.stringify(o)).digest("hex");
const common=["kind","repository","repositoryId","environment","schema","baseRevision","snapshotDigest"];
const fields={editorial:["path","content"],admission:["index","studentDigest","domain_id","role","photo"]};
const namespace={repository:P.repository,repositoryId:P.repositoryId,environment:"development",schema:"three-domains-v1",baseRevision:P.revision};
function createDevAdminHttp(config,report=()=>{}){
 if(!exact(config,["mode","origin","authOrigin","publishableKey","request","now","snapshotRaw","expectedDigest"])||config.mode!=="development"||config.origin!==DEV_ORIGIN||config.authOrigin!==AUTH_ORIGIN)fail("DEV_CONFIG_REQUIRED");
 const baseline=openSnapshot({raw:config.snapshotRaw,expectedDigest:config.expectedDigest});
 const verifySession=createDevSessionVerifier({mode:config.mode,origin:config.authOrigin,publishableKey:config.publishableKey,request:config.request,now:config.now},report);
 const base={...namespace,snapshotDigest:baseline.snapshotDigest};
 async function prepare(type,{bearer,raw}){
  const actor=verifyActor(await verifySession(bearer));let e;
  if(typeof raw!=="string"||Buffer.byteLength(raw)>(type==="editorial"?262144:32768))fail("INVALID_ENVELOPE");
  try{e=JSON.parse(raw);}catch{fail("INVALID_ENVELOPE");}
  if(!exact(e,[...common,...fields[type]])||e.kind!=="institutional-dev-"+type+"-request-v1")fail("INVALID_ENVELOPE");
  for(const [k,v] of Object.entries(base))if(e[k]!==v)fail(k==="snapshotDigest"||k==="baseRevision"?"STALE_BASE":"INVALID_ENVELOPE");
  // Reuse replay validators with the actual source revision internally; bind output
  // to the immutable migrated snapshot digest, not to a nonexistent migrated commit.
  const checkedSession=async t=>{const a=await verifySession(t);if(!same(actor,verifyActor(a)))fail("FORBIDDEN");return a;};
  const readHead=async()=>baseline.baseRevision;
  const readSnapshot=async sha=>{if(sha!==baseline.baseRevision)fail("STALE_BASE");const s=baseline.read();return {sha,data:s.data,assets:s.assets};};
  const gate=(type==="editorial"?createExpandedReviewGate:createTransferGate)({verifySession:checkedSession,readHead,readSnapshot});
  const input=JSON.stringify({baseSha:baseline.baseRevision,...Object.fromEntries(fields[type].map(k=>[k,e[k]]))});
  const v=await gate.prepare({bearer,raw:input});
  await checkedSession(bearer);
  const payload=type==="editorial"?{path:v.path,proposedData:v.proposedData,changes:v.changes}:{history:v.history,proposedFiles:v.proposedFiles,changes:v.changes,counts:v.counts,atomicFilesRequired:true,admissionEffective:false};
  const result={kind:"institutional-dev-"+type+"-proposal-v1",...base,actorId:actor.userId,...payload,requiresHumanReview:true,writeEnabled:false,deployEnabled:false};
  return {...result,digest:hash({...result,sessionId:actor.sessionId})};
 }
 const handler=createAdminHandler({origin:config.origin,enableDraftWrites:false,service:{async invoke(op,input){
  if(op==="prepare")return prepare("editorial",input);
  if(op==="prepareAdmission")return prepare("admission",input);
  if(op!=="snapshot")fail("FORBIDDEN");
  const actor=verifyActor(await verifySession(input.bearer)),s=baseline.read();
  if(!same(actor,verifyActor(await verifySession(input.bearer))))fail("FORBIDDEN");
  return {...s,writeEnabled:false,deployEnabled:false};
 }}});
 return async req=>{
  let url;try{url=new URL(req.url);}catch{}
  if(!url||url.origin!==config.origin||!allowed.has(url.pathname))return new Response(JSON.stringify({ok:false,error:"NOT_FOUND"}),{status:404,headers:{"Content-Type":"application/json","Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
  return handler(req);
 };
}
module.exports={createDevAdminHttp};
