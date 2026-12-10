"use strict";
// Candidate only: no writer-compatible envelope, persistence, network or endpoint.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs");
const {createCenter,FIELDS}=require("../admin-center/model.cjs");
const {validate}=require("../../js/content-safety.js");
const PATHS=Object.freeze({"data_intro.json":"intro","data_news.json":"news","data_events.json":"events","data_domains.json":"domains_info","data_researchers.json":"researchers","data_coordinators.json":"coordinators","data_emeriti.json":"emeriti","data_publications.json":"publications","data_theses.json":"theses","data_ic.json":"ic"});
const SHA=/^[a-f0-9]{40}$/,own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const exact=(o,keys)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
const copy=x=>JSON.parse(JSON.stringify(x));
function parse(raw){
 if(typeof raw!=="string"||Buffer.byteLength(raw,"utf8")>262144)fail("INVALID_ENVELOPE");
 let e;try{e=JSON.parse(raw);}catch{fail("INVALID_ENVELOPE");}
 if(!exact(e,["path","baseSha","content"])||typeof e.path!=="string"||!own(PATHS,e.path)||typeof e.baseSha!=="string"||!SHA.test(e.baseSha)||typeof e.content!=="string")fail("INVALID_ENVELOPE");
 let value;try{value=JSON.parse(e.content);}catch{fail("INVALID_CONTENT");}
 if(!validate(PATHS[e.path],value))fail("INVALID_CONTENT");
 return {...e,value};
}
function replay(center,bucket,before,after){
 if(bucket==="intro"){
  const changed=["pt","en","es"].filter(l=>before[l]!==after[l]);
  if(!changed.length)fail("NO_CHANGES");
  center.applyIntro(Object.fromEntries(["pt","en","es"].map(l=>[l,after[l].replace(/<br\s*\/?>/gi,"\n")])));
  return;
 }
 const sections=bucket==="ic"?["ic.coords","ic.docs","ic.students"]:[bucket];
 let count=0;
 for(const section of sections){
  const key=section.slice(3),a=bucket==="ic"?before[key]:before,b=bucket==="ic"?after[key]:after;
  if(b.length<a.length)fail("DELETE_NOT_SUPPORTED");
  if(section==="domains_info"&&b.length!==a.length)fail("DOMAIN_COUNT_IMMUTABLE");
  for(let i=0;i<b.length;i++){
   if(i<a.length&&same(a[i],b[i]))continue;
   if(++count>20)fail("TOO_MANY_CHANGES");
   const input=Object.fromEntries(FIELDS[section].map(k=>[k,b[i][k]]));
   if(i<a.length)center.edit(section,section==="domains_info"?a[i].id:i,input);
   else center.append(section,input);
  }
 }
 if(!count)fail("NO_CHANGES");
}
function createExpandedReviewGate({verifySession,readSnapshot,readHead}){
 if(![verifySession,readSnapshot,readHead].every(x=>typeof x==="function"))throw Error("Trusted adapters required");
 return Object.freeze({async prepare({bearer,raw}){
  if(typeof bearer!=="string"||!bearer||bearer.length>16384)fail("FORBIDDEN");
  const actor=verifyActor(await verifySession(bearer)),e=parse(raw),bucket=PATHS[e.path];
  if(await readHead()!==e.baseSha)fail("STALE_BASE");
  // Adapter MUST provide all ten canonical files and section-specific approved assets at one immutable commit.
  const snap=await readSnapshot(e.baseSha);
  if(!snap||snap.sha!==e.baseSha)fail("STALE_BASE");
  let center;try{center=createCenter({data:copy(snap.data),assets:copy(snap.assets)});}catch{fail("INVALID_BASELINE");}
  const before=center.snapshot()[bucket];
  try{replay(center,bucket,before,e.value);}catch(err){if(err.code)throw err;fail("INVALID_TRANSITION");}
  const result=center.snapshot(),after=result[bucket];
  // Reject attempts to overwrite system-generated IDs, order, counters or other immutable fields.
  if(!same(after,e.value))fail("NONCANONICAL_OR_IMMUTABLE");
  const changes=center.changes();
  if(!changes.length)fail("NO_CHANGES");
  const next=verifyActor(await verifySession(bearer));
  if(!same(actor,next))fail("FORBIDDEN");
  if(await readHead()!==e.baseSha)fail("STALE_BASE");
  const canonical=JSON.stringify(after,null,2)+"\n";
  const digest=createHash("sha256").update(JSON.stringify({kind:"expanded-review-candidate-v1",path:e.path,baseSha:e.baseSha,content:canonical,actorId:actor.userId})).digest("hex");
  return {kind:"expanded-review-candidate-v1",repository:"guigrigoli-design/lcm-content-sandbox",baseSha:e.baseSha,path:e.path,digest,actorId:actor.userId,changes,proposedData:after,requiresHumanReview:true,writeEnabled:false};
 }});
}
module.exports={createExpandedReviewGate,PATHS};
