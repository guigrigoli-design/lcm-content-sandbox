"use strict";
// Server-only assembly. No HTTP listener, default transports, credentials or activation.
const {verifyActor}=require("./gate.cjs"),{createInstallationIssuer,validToken}=require("./github-app.cjs");
const {createSnapshotReader}=require("./github-snapshot.cjs"),{createExpandedReviewGate}=require("./expanded-gate.cjs"),{createTransferGate}=require("./ic-transfer.cjs"),{createIntentService}=require("./expanded-intent.cjs");
const expanded=require("./expanded-writer.cjs"),admission=require("./ic-admission-writer.cjs");
const {createIntentJournal,createExpandedJournal,createAdmissionJournal}=require("./postgres-adapters.cjs");
const {isDeepStrictEqual:same}=require("node:util");
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function createCandidateService({verifySession,request,app,writerQuery,clock=Date.now,enableDraftWrites=false}){
 if(typeof verifySession!=="function"||typeof request!=="function"||typeof writerQuery!=="function"||typeof clock!=="function"||typeof enableDraftWrites!=="boolean"||!exact(app,["clientId","installationId","privateKey"]))throw Error("Trusted service configuration required");
 const issuer=createInstallationIssuer({...app,request,clock});
 const intentJournal=createIntentJournal({query:writerQuery}),expandedJournal=createExpandedJournal({query:writerQuery}),admissionJournal=createAdmissionJournal({query:writerQuery});
 const routes=Object.freeze({snapshot:["bearer"],prepare:["bearer","raw"],rehearse:["bearer","raw","confirmedDigest"],prepareAdmission:["bearer","raw"],submit:["bearer","raw","approvedDigest","confirmedManifestDigest"],submitAdmission:["bearer","raw","approvedDigest"]});
 async function invoke(operation,input){
  if(!Object.hasOwn(routes,operation)||!exact(input,routes[operation])||typeof input.bearer!=="string"||input.bearer.length>16384||!input.bearer)fail("INVALID_REQUEST");
  if((operation==="submit"||operation==="submitAdmission")&&!enableDraftWrites)fail("DRAFT_WRITES_DISABLED");
  if(Object.hasOwn(input,"raw")&&(typeof input.raw!=="string"||Buffer.byteLength(input.raw)>262144))fail("INVALID_REQUEST");
  const who=verifyActor(await verifySession(input.bearer));
  const {token,expiresAt}=await issuer.mint();
  if(!validToken(token)||expiresAt<=clock()+120000)fail("INSTALLATION_UNCONFIRMED");
  if(!same(who,verifyActor(await verifySession(input.bearer))))fail("FORBIDDEN");
  // Per-operation, non-cached credential; no token returned. POST only from the specific writer.
  const scoped=async(url,opt)=>{
   if(expiresAt<=clock()+30000)fail("INSTALLATION_EXPIRED");
   if(opt?.method==="POST"&&(!enableDraftWrites||!["submit","submitAdmission"].includes(operation)))fail("DRAFT_WRITES_DISABLED");
   return request(url,opt);
  };
  const {readHead,readSnapshot}=createSnapshotReader({request:scoped,token});
  const boundVerify=async bearer=>{if(bearer!==input.bearer)fail("FORBIDDEN");const a=await verifySession(bearer);if(!same(who,verifyActor(a)))fail("FORBIDDEN");return a;};
  const deps={verifySession:boundVerify,readHead,readSnapshot};
  const gate=createExpandedReviewGate(deps),transfer=createTransferGate(deps);
  if(operation==="snapshot"){const sha=await readHead(),s=await readSnapshot(sha);await boundVerify(input.bearer);return {kind:"sandbox-admin-snapshot",...s,writeEnabled:false};}
  if(operation==="prepare")return gate.prepare(input);
  if(operation==="prepareAdmission")return transfer.prepare(input);
  if(operation==="rehearse")return createIntentService({...deps,prepare:gate.prepare,journal:intentJournal}).rehearse(input);
  if(operation==="submit")return expanded.createExpandedSubmission({...deps,prepare:gate.prepare,journal:expandedJournal,github:expanded.createGithubWriter({request:scoped,installationToken:token})})(input);
  return admission.createAdmissionSubmission({...deps,prepare:transfer.prepare,journal:admissionJournal,github:admission.createGithubWriter({request:scoped,installationToken:token})})(input);
 }
 return Object.freeze({invoke});
}
module.exports={createCandidateService};
