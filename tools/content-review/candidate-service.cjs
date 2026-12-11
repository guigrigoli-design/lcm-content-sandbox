"use strict";
// Server-only assembly. No HTTP listener, default transports, credentials or activation.
const {verifyActor}=require("./gate.cjs"),{createInstallationIssuer,validToken}=require("./github-app.cjs");
const {createSnapshotReader}=require("./github-snapshot.cjs"),{createExpandedReviewGate}=require("./expanded-gate.cjs"),{createTransferGate}=require("./ic-transfer.cjs"),{createIntentService}=require("./expanded-intent.cjs");
const expanded=require("./expanded-writer.cjs"),admission=require("./ic-admission-writer.cjs");
const {createIntentJournal,createExpandedJournal,createAdmissionJournal}=require("./postgres-adapters.cjs");
const er=require("./expanded-reconciliation.cjs"),ar=require("./ic-admission-reconciliation.cjs"),ed=require("./expanded-human-decisions.cjs"),ad=require("./ic-admission-human-decisions.cjs");
const {createJournalReader:expandedReader}=require("./expanded-journal-reader.cjs"),{createJournalReader:admissionReader}=require("./ic-admission-journal-reader.cjs");
const {isDeepStrictEqual:same}=require("node:util");
const {createPublicKey,createPrivateKey}=require("node:crypto");
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const appKeys=["clientId","installationId","privateKey"];
function keyIdentity(app){
 try{return createPublicKey(createPrivateKey(app.privateKey)).export({type:"spki",format:"der"});}
 catch{throw Error("Invalid App signing key");}
}
function createCandidateService({verifySession,request,app,readApp,writeApp,writerQuery,readerQuery,deciderQuery,clock=Date.now,enableDraftWrites=false}){
 if(typeof verifySession!=="function"||typeof request!=="function"||typeof writerQuery!=="function"||typeof clock!=="function"||typeof enableDraftWrites!=="boolean"||app!==undefined||!exact(readApp,appKeys))throw Error("Trusted service configuration required");
 if(typeof readerQuery!=="function"||typeof deciderQuery!=="function")throw Error("Separate reader and decider required");
 if(!enableDraftWrites&&writeApp!==undefined)throw Error("Write credentials forbidden while disabled");
 if(enableDraftWrites){
  if(!exact(writeApp,appKeys))throw Error("Separate write App required");
  if(readApp.clientId===writeApp.clientId||readApp.installationId===writeApp.installationId||keyIdentity(readApp).equals(keyIdentity(writeApp)))throw Error("App identities must be segregated");
 }
 const readIssuer=createInstallationIssuer({...readApp,request,clock,permissionMode:"read"});
 const writeIssuer=enableDraftWrites?createInstallationIssuer({...writeApp,request,clock,permissionMode:"write"}):null;
 const intentJournal=createIntentJournal({query:writerQuery}),expandedJournal=createExpandedJournal({query:writerQuery}),admissionJournal=createAdmissionJournal({query:writerQuery});
 const routes=Object.freeze({snapshot:["bearer"],prepare:["bearer","raw"],rehearse:["bearer","raw","confirmedDigest"],prepareAdmission:["bearer","raw"],submit:["bearer","raw","approvedDigest","confirmedManifestDigest"],submitAdmission:["bearer","raw","approvedDigest"],reconcile:["bearer","digest"],reconcileAdmission:["bearer","digest"],previewDecision:["bearer","digest"],previewAdmissionDecision:["bearer","digest"],decide:["bearer","digest","decisionId","decision","reasonCode","approvedEvidenceHash"],decideAdmission:["bearer","digest","decisionId","decision","reasonCode","approvedEvidenceHash"]});
 async function invoke(operation,input){
  if(!Object.hasOwn(routes,operation)||!exact(input,routes[operation])||typeof input.bearer!=="string"||input.bearer.length>16384||!input.bearer)fail("INVALID_REQUEST");
  if((operation==="submit"||operation==="submitAdmission")&&!enableDraftWrites)fail("DRAFT_WRITES_DISABLED");
  if(Object.hasOwn(input,"raw")&&(typeof input.raw!=="string"||Buffer.byteLength(input.raw)>262144))fail("INVALID_REQUEST");
  if(Object.hasOwn(input,"digest")&&(typeof input.digest!=="string"||!/^[a-f0-9]{64}$/.test(input.digest)))fail("INVALID_REQUEST");
  const who=verifyActor(await verifySession(input.bearer));
  const writing=["submit","submitAdmission"].includes(operation);
  const {token,expiresAt}=await (writing?writeIssuer:readIssuer).mint();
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
  const observation=["reconcile","reconcileAdmission","previewDecision","previewAdmissionDecision","decide","decideAdmission"].includes(operation);
  if(observation){
   const ic=["reconcileAdmission","previewAdmissionDecision","decideAdmission"].includes(operation),observer=ic?ar:er,decisions=ic?ad:ed;
   const reconcile=observer.createReconciliation({verifySession:boundVerify,readJournal:(ic?admissionReader:expandedReader)({query:readerQuery}),github:observer.createReadOnlyInspector({request:scoped,token})});
   if(operation==="reconcile"||operation==="reconcileAdmission")return reconcile(input);
   const d=decisions.createHumanDecisionService({verifySession:boundVerify,reconcile,recordDecision:decisions.createDecisionRecorder({query:deciderQuery})});
   return operation.startsWith("preview")?d.preview(input):d.decide(input);
  }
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
