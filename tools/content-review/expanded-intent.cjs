"use strict";
// Expanded write-intent rehearsal only. No remote transport, tokens, GitHub mutation or hosted journal.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs");
const {PATHS}=require("./expanded-gate.cjs");
const {validate}=require("../../js/content-safety.js");
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
function createIntentService({prepare,verifySession,readHead,journal}){
 if(![prepare,verifySession,readHead,journal?.reserve,journal?.record].every(x=>typeof x==="function"))throw Error("Trusted adapters required");
 return Object.freeze({async rehearse({bearer,raw,confirmedDigest}){
  if(typeof bearer!=="string"||!bearer||bearer.length>16384||typeof confirmedDigest!=="string"||!DIGEST.test(confirmedDigest))fail("INVALID_CONFIRMATION");
  const who=verifyActor(await verifySession(bearer));
  const p=await prepare({bearer,raw});
  if(!p||p.kind!=="expanded-review-candidate-v1"||p.repository!=="guigrigoli-design/lcm-content-sandbox"||p.writeEnabled!==false||p.requiresHumanReview!==true||p.actorId!==who.userId||typeof p.path!=="string"||!Object.hasOwn(PATHS,p.path)||typeof p.baseSha!=="string"||!SHA.test(p.baseSha)||!validate(PATHS[p.path],p.proposedData))fail("INVALID_CANDIDATE");
  const canonical=JSON.stringify(p.proposedData,null,2)+"\n";
  const expected=hash({kind:p.kind,path:p.path,baseSha:p.baseSha,content:canonical,actorId:who.userId});
  if(p.digest!==expected||confirmedDigest!==expected)fail("INVALID_CONFIRMATION");
  const check=async()=>{
   if(!same(who,verifyActor(await verifySession(bearer))))fail("FORBIDDEN");
   if(await readHead()!==p.baseSha)fail("STALE_BASE");
  };
  await check();
  // Unique per candidate; session is recorded, never returned to the client.
  const reservation={digest:expected,actorId:who.userId,sessionId:who.sessionId,baseSha:p.baseSha,path:p.path};
  if(await journal.reserve(reservation)!==true)fail("DUPLICATE_OR_PENDING");
  try{
   await check();
   const manifest={kind:"expanded-write-intent-rehearsal-v1",repository:p.repository,baseSha:p.baseSha,path:p.path,candidateDigest:expected,contentDigest:createHash("sha256").update(canonical).digest("hex"),operations:["read-base-tree","prepare-single-file-tree","prepare-commit","prepare-review-ref","prepare-draft-pr"],remoteEffects:false,requiresHumanReview:true,writeEnabled:false};
   if(await journal.record({digest:expected,state:"rehearsed",manifestDigest:hash(manifest)})!==true)fail("JOURNAL_UNAVAILABLE");
   await check();
   return manifest;
  }catch{
   // Never retry or invoke the legacy writer. Ambiguous audit outcome requires inspection.
   try{await journal.record({digest:expected,state:"inspection_required"});}catch{}
   fail("INSPECTION_REQUIRED");
  }
 }});
}
module.exports={createIntentService};
