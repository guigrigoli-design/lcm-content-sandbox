"use strict";
const {createHash}=require("node:crypto"),safety=require("../../js/content-safety.js");
const copy=x=>JSON.parse(JSON.stringify(x)),own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
function snapshot(data){
 if(!data||!Array.isArray(data.students)||data.students.some(x=>!x||typeof x!=="object"||own(x,"domain_id")))throw Error("LEGACY_SCHEMA_INVALID");
 // Temporary value checks the schema only; never determines the final assignment.
 if(!safety.validate("ic",{...data,students:data.students.map(r=>({...r,domain_id:1}))}))throw Error("LEGACY_SCHEMA_INVALID");
 return createHash("sha256").update(JSON.stringify(data),"utf8").digest("hex");
}
function prepare(data){return {sourceDigest:snapshot(data),assignments:data.students.map((_,index)=>({index,domain_id:null})),requiresHumanReview:true};}
function migrate(data,plan){
 const digest=snapshot(data);
 if(!plan||Object.keys(plan).length!==2||plan.sourceDigest!==digest||!Array.isArray(plan.assignments)||plan.assignments.length!==data.students.length)throw Error("PLAN_INVALID");
 const ids=new Map();for(const a of plan.assignments){if(!a||Object.keys(a).length!==2||!own(a,"index")||!own(a,"domain_id")||!Number.isSafeInteger(a.index)||a.index<0||a.index>=data.students.length||ids.has(a.index)||!safety.DOMAIN_IDS.includes(a.domain_id))throw Error("ASSIGNMENT_INVALID");ids.set(a.index,a.domain_id);}
 const proposedData=copy(data);proposedData.students=proposedData.students.map((r,i)=>({...r,domain_id:ids.get(i)}));
 if(!safety.validate("ic",proposedData))throw Error("TARGET_INVALID");
 return {kind:"lcm-ic-domain-migration-review-v1",sourceDigest:digest,requiresHumanReview:true,proposedData};
}
module.exports={prepare,migrate};