"use strict";
// Offline migration preparation only. No file I/O, network, credentials or writer envelope.
const {createHash}=require("node:crypto"),safety=require("../../js/content-safety.js");
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const copy=x=>JSON.parse(JSON.stringify(x));
const fields=["subarea_id","title","authors","journal","year","link","downloads"];
function legacySnapshot(rows){
 if(!Array.isArray(rows)||rows.length>10000||!rows.every(x=>exact(x,fields)&&[1,2,3,4].includes(x.subarea_id)))throw Error("LEGACY_SCHEMA_INVALID");
 // Substitute a temporary valid ID exclusively to validate metadata; never used as assignment.
 if(!safety.validate("publications",rows.map(({subarea_id,...metadata})=>({domain_id:1,...metadata}))))throw Error("LEGACY_METADATA_INVALID");
 return {sourceDigest:createHash("sha256").update(JSON.stringify(rows),"utf8").digest("hex"),recordCount:rows.length};
}
function prepareClassification(rows){
 const snapshot=legacySnapshot(rows);
 return {...snapshot,domains:copy(safety.DOMAIN_TITLES),assignments:rows.map((r,index)=>({index,domain_id:null})),requiresHumanReview:true};
}
function migratePublications(rows,plan){
 const snapshot=legacySnapshot(rows);
 if(!exact(plan,["sourceDigest","assignments"])||plan.sourceDigest!==snapshot.sourceDigest||!Array.isArray(plan.assignments)||plan.assignments.length!==rows.length)throw Error("CLASSIFICATION_PLAN_UNCONFIRMED");
 const choices=new Map();
 for(const a of plan.assignments){
  if(!exact(a,["index","domain_id"])||!Number.isSafeInteger(a.index)||a.index<0||a.index>=rows.length||!safety.DOMAIN_IDS.includes(a.domain_id)||choices.has(a.index))throw Error("CLASSIFICATION_ASSIGNMENT_INVALID");
  choices.set(a.index,a.domain_id);
 }
 const proposedRows=rows.map(({subarea_id,...metadata},index)=>({domain_id:choices.get(index),...copy(metadata)}));
 if(!safety.validate("publications",proposedRows))throw Error("TARGET_SCHEMA_INVALID");
 const counts=Object.fromEntries(safety.DOMAIN_IDS.map(id=>[id,proposedRows.filter(r=>r.domain_id===id).length]));
 return {kind:"lcm-publications-domain-migration-review-v1",...snapshot,requiresHumanReview:true,domainCounts:counts,proposedRows};
}
module.exports={prepareClassification,migratePublications};
