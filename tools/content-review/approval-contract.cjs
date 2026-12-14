"use strict";
// Same contract on both local simulators. The trusted installation fixes its scope.
const {createHash}=require("node:crypto");
const {validate}=require("../../js/content-safety.js");
const {repository}=require("./simulation-scope.cjs");
const hash=s=>createHash("sha256").update(s,"utf8").digest("hex");
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const digest=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const fields=["kind","draftId","version","lifecycleRevision","contentDigest","evidenceHash","reasonCode"];
const deny=()=>{throw Error("INVALID_APPROVAL");};

// Match PostgreSQL's immutable submission evidence, without changing its format.
function evidence(p) {
  const r=p.review;
  return hash(["lcm-review-decision-v1",p.id,r.kind,r.draftId,r.version,r.lifecycleRevision,
    p.baseSha,r.contentDigest,p.reviewerId].join("|"));
}
function binding(g) {
  const r=g?.review;
  if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==fields.length||
     !fields.every(k=>Object.hasOwn(r,k))||r.kind!=="editorial"||r.reasonCode!=="verified_content"||
     g.repository!==repository||!["data_news.json","data_events.json"].includes(g.path)||
     ![g.id,g.authorId,g.reviewerId,g.decisionId,r.draftId].every(uuid)||g.authorId===g.reviewerId||
     !digest(g.digest)||typeof g.baseSha!=="string"||!/^[a-f0-9]{40}$/.test(g.baseSha)||
     !Number.isInteger(r.version)||r.version<1||r.version>100||
     !Number.isInteger(r.lifecycleRevision)||r.lifecycleRevision<0||r.lifecycleRevision>1000||
     !digest(r.contentDigest)||!digest(r.evidenceHash)||r.evidenceHash!==evidence(g))deny();
  // Stable ordering. A historical confirmation or another installation cannot authorize this operation.
  return hash(JSON.stringify(["lcm-governed-approval-v2",repository,g.id,g.digest,g.path,g.baseSha,
    g.authorId,g.reviewerId,g.decisionId,...fields.map(k=>r[k])]));
}
function verifyApproval(p,id,expected) {
  if(p?.id!==id||p.status!=="approved"||p.approvedDigest!==expected||
     typeof p.content!=="string"||Buffer.byteLength(p.content)>250000)deny();
  const key=binding({...p,digest:expected});
  const {path,baseSha,content}=p;
  if(hash(content)!==p.review.contentDigest||hash(JSON.stringify({path,baseSha,content}))!==expected)deny();
  let rows;
  try{rows=JSON.parse(content);}catch{deny();}
  if(JSON.stringify(rows)!==content||!validate(path==="data_news.json"?"news":"events",rows))deny();
  return key;
}
function executionGrant(p,actor) {
  const approval=verifyApproval(p,p.id,p.approvedDigest);
  const review=Object.freeze(Object.fromEntries(fields.map(k=>[k,p.review[k]])));
  return Object.freeze({action:"simulate",repository,approval,id:p.id,digest:p.approvedDigest,baseSha:p.baseSha,
    path:p.path,decisionId:p.decisionId,review,authorId:p.authorId,reviewerId:p.reviewerId,
    userId:actor.userId,sessionId:actor.sessionId});
}
module.exports=Object.freeze({verifyApproval,binding,executionGrant});
