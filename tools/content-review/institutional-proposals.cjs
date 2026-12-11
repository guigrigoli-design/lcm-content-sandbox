"use strict";
// Contract rehearsal only. Distinct institutional namespace; never mount on hosted HTTP.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs"),{createExpandedReviewGate}=require("./expanded-gate.cjs"),{createTransferGate}=require("./ic-transfer.cjs");
const plan=require("./institutional-read-plan.json");
const repository=plan.repository,repositoryId=plan.repositoryId,legacyRevision=plan.revision;
const stage="local-rehearsal",schema="three-domains-v1",SHA=/^[a-f0-9]{40}$/;
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fail=code=>{const e=Error(code);e.code=code;throw e;};
const copy=x=>JSON.parse(JSON.stringify(x)),digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const common=["kind","repository","repositoryId","stage","schema","baseSha"];
const fields={editorial:["path","content"],admission:["index","studentDigest","domain_id","role","photo"]};
const requestKinds={editorial:"institutional-editorial-local-request-v1",admission:"institutional-admission-local-request-v1"};
const resultKinds={editorial:"institutional-editorial-local-proposal-v1",admission:"institutional-admission-local-proposal-v1"};
function createInstitutionalProposalRehearsal(config){
 if(!exact(config,["mode","verifySession","readHead","readSnapshot"])||config.mode!=="local-test"||![config.verifySession,config.readHead,config.readSnapshot].every(x=>typeof x==="function"))fail("LOCAL_ONLY");
 const {verifySession,readHead,readSnapshot}=config;
 async function prepare(type,input){
  if(!exact(input,["bearer","raw"])||typeof input.bearer!=="string"||!input.bearer||input.bearer.length>16384||typeof input.raw!=="string"||Buffer.byteLength(input.raw)> (type==="editorial"?262144:32768))fail("INVALID_ENVELOPE");
  const who=verifyActor(await verifySession(input.bearer));let e;
  try{e=JSON.parse(input.raw);}catch{fail("INVALID_ENVELOPE");}
  if(!exact(e,[...common,...fields[type]])||e.kind!==requestKinds[type]||e.repository!==repository||e.repositoryId!==repositoryId||e.stage!==stage||e.schema!==schema||typeof e.baseSha!=="string"||!SHA.test(e.baseSha))fail("INVALID_ENVELOPE");
  if(e.baseSha===legacyRevision)fail("MIGRATION_REQUIRED");
  // Dependencies must be local, synthetic, server-owned. No real migrated revision is approved here.
  const checkedSnapshot=async sha=>{
   const s=await readSnapshot(sha);
   if(!exact(s,["kind","repository","repositoryId","stage","schema","sha","data","assets"])||s.kind!=="institutional-local-migrated-snapshot-v1"||s.repository!==repository||s.repositoryId!==repositoryId||s.stage!==stage||s.schema!==schema||s.sha!==sha)fail("INVALID_BASELINE");
   return {sha,data:copy(s.data),assets:copy(s.assets)};
  };
  const checkedSession=async bearer=>{const a=await verifySession(bearer);if(!same(who,verifyActor(a)))fail("FORBIDDEN");return a;};
  // Reuse validation, not the sandbox contract or its digest.
  const gate=(type==="editorial"?createExpandedReviewGate:createTransferGate)({verifySession:checkedSession,readHead,readSnapshot:checkedSnapshot});
  const raw=JSON.stringify(Object.fromEntries(["baseSha",...fields[type]].map(k=>[k,e[k]])));
  const validated=await gate.prepare({bearer:input.bearer,raw});
  if(!same(who,verifyActor(await verifySession(input.bearer))))fail("FORBIDDEN");
  if(await readHead()!==e.baseSha)fail("STALE_BASE");
  const payload=type==="editorial"?{path:validated.path,proposedData:validated.proposedData,changes:validated.changes}:{history:validated.history,proposedFiles:validated.proposedFiles,changes:validated.changes,counts:validated.counts,atomicFilesRequired:true,admissionEffective:false};
  const result={kind:resultKinds[type],repository,repositoryId,stage,schema,baseSha:e.baseSha,actorId:who.userId,...payload,requiresHumanReview:true,writeEnabled:false,deployEnabled:false,syntheticOnly:true};
  return {...result,digest:digest({...result,sessionId:who.sessionId})};
 }
 return Object.freeze({prepareEditorial:input=>prepare("editorial",input),prepareAdmission:input=>prepare("admission",input)});
}
module.exports={createInstitutionalProposalRehearsal};
