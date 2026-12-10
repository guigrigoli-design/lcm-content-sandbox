"use strict";
// Server-side review preparation ONLY. No GitHub mutation, network or persistence.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {validate,localImage,link}=require("../../js/content-safety.js");
const paths=Object.freeze({"data_news.json":"news","data_events.json":"events"});
const SHA=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const jsonCopy=x=>JSON.parse(JSON.stringify(x));
const hash=x=>createHash("sha256").update(x).digest("hex");
function parseEnvelope(raw){
 if(typeof raw!=="string"||Buffer.byteLength(raw,"utf8")>262144)fail("INVALID_ENVELOPE");
 let e;try{e=JSON.parse(raw);}catch{fail("INVALID_ENVELOPE");}
 if(!e||typeof e!=="object"||Array.isArray(e)||Object.keys(e).length!==3||!["path","baseSha","content"].every(k=>own(e,k))||typeof e.path!=="string"||!own(paths,e.path)||typeof e.baseSha!=="string"||!SHA.test(e.baseSha)||typeof e.content!=="string")fail("INVALID_ENVELOPE");
 let rows;try{rows=JSON.parse(e.content);}catch{fail("INVALID_CONTENT");}
 if(!validate(paths[e.path],rows))fail("INVALID_CONTENT");
 return {path:e.path,baseSha:e.baseSha,rows};
}
function verifyActor(a){
 if(!a||a.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))fail("FORBIDDEN");
 return {userId:a.userId,sessionId:a.sessionId};
}
function diffRows(bucket,before,after,assets){
 if(after.length<before.length)fail("DELETE_NOT_SUPPORTED");
 const media=new Set(assets.filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x)));
 let maxId=bucket==="events"?before.reduce((m,r)=>Math.max(m,r.id),0):0;
 const changes=[];
 for(let i=0;i<after.length;i++){
  const old=before[i],row=after[i];
  if(bucket==="events"&&(old?row.id!==old.id:row.id!==++maxId))fail("EVENT_ID_CONFLICT");
  if(old&&same(old,row))continue;
  if(bucket==="news"&&(!old||old.image!==row.image)){
   const image=localImage(row.image);
   if(!image||!media.has(image.split("?")[0]))fail("UNAPPROVED_IMAGE");
  }
  if(bucket==="events"&&(!old||old.material_link!==row.material_link)&&!link(row.material_link))fail("INVALID_MATERIAL");
  changes.push({index:i,operation:old?"update":"append",fields:Object.keys(row).filter(k=>!old||!same(old[k],row[k])).sort()});
  if(changes.length>20)fail("TOO_MANY_CHANGES");
 }
 if(!changes.length)fail("NO_CHANGES");
 return changes;
}
// Dependencies must be server-owned adapters. verifySession MUST cryptographically verify
// the bearer, bind user/session IDs to the verified token, and query current authorization.
// readSnapshot MUST read canonical main at one immutable commit, not request-supplied data.
function createReviewGate({verifySession,readSnapshot,readHead}){
 if(typeof verifySession!=="function"||typeof readSnapshot!=="function")throw Error("Trusted adapters required");
 async function prepare({bearer,raw}){
  if(typeof bearer!=="string"||!bearer||bearer.length>16384)fail("FORBIDDEN");
  const actor=verifyActor(await verifySession(bearer));
  const e=parseEnvelope(raw),bucket=paths[e.path];
  const snap=await readSnapshot(e.path);
  if(!snap||typeof snap.sha!=="string"||!SHA.test(snap.sha)||!Array.isArray(snap.assets)||!validate(bucket,snap.rows))fail("INVALID_BASELINE");
  if(e.baseSha!==snap.sha)fail("STALE_BASE");
  const before=jsonCopy(snap.rows),after=jsonCopy(e.rows);
  const changes=diffRows(bucket,before,after,snap.assets);
  // Canonicalize unchanged rows to preserve their original representation.
  const content=JSON.stringify(after.map((r,i)=>i<before.length&&same(before[i],r)?before[i]:r),null,2)+"\n";
  const next=verifyActor(await verifySession(bearer));
  if(!same(actor,next))fail("FORBIDDEN");
  if(readHead!==undefined&&(typeof readHead!=="function"||await readHead()!==snap.sha))fail("STALE_BASE");
  const digest=hash(JSON.stringify({path:e.path,baseSha:snap.sha,content}));
  return {kind:"review-plan-only",repository:"guigrigoli-design/lcm-content-sandbox",baseBranch:"main",baseSha:snap.sha,path:e.path,content,changes,digest,actorId:actor.userId,requiresHumanReview:true};
 }
 return Object.freeze({prepare});
}
module.exports={createReviewGate,verifyActor};
