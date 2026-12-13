"use strict";
// Local proposal review queue, not GitHub submission or approval.
const {verifyActor}=require("./gate.cjs"),{isDeepStrictEqual:same}=require("node:util");
const {createDraftService}=require("./draft-service.cjs"),{createAdmissionDraftService}=require("./admission-draft-service.cjs");
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,HASH=/^[a-f0-9]{64}$/;
const valid=(x,r)=>typeof x==="string"&&r.test(x),int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b,fail=c=>{throw Error(c);};
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const fields=["id","kind","draftId","version","lifecycleRevision","baseSha","contentDigest","reviewerId","submittedAt"];
const flags=Object.freeze({syntheticOnly:true,writeEnabled:false,deployEnabled:false,requiresHumanReview:true,executionEnabled:false,approvalRecorded:false});
function createReviewQueue(config){
 if(!exact(config,["mode","verifySession","readHead","readSnapshot","query"])||config.mode!=="local-test"||![config.verifySession,config.readHead,config.readSnapshot,config.query].every(x=>typeof x==="function"))fail("LOCAL_ONLY");
 const {verifySession,readHead,query}=config,auth=async b=>{if(typeof b!=="string"||!b||b.length>16384)fail("FORBIDDEN");return verifyActor(await verifySession(b));};
 const recheck=async(b,a)=>{if(!same(a,await auth(b)))fail("FORBIDDEN");};
 const kindOK=k=>["editorial","admission"].includes(k);
 function meta(x){const m=Object.fromEntries(fields.map(k=>[k,x?.[k]]));if(!valid(m.id,UUID)||!kindOK(m.kind)||!valid(m.draftId,UUID)||!int(m.version,1,100)||!int(m.lifecycleRevision,0,1000)||!valid(m.baseSha,SHA)||!valid(m.contentDigest,HASH)||!valid(m.reviewerId,UUID)||typeof m.submittedAt!=="string"||!Number.isFinite(Date.parse(m.submittedAt)))fail("REVIEW_QUEUE_UNCONFIRMED");return m;}
 async function db(sql,p){let r;try{r=await query(sql,p);}catch{fail("REVIEW_QUEUE_UNCONFIRMED");}const x=r?.rows?.[0]?.result;if(r?.rows?.length!==1||typeof x?.status!=="string")fail("REVIEW_QUEUE_UNCONFIRMED");if(x.status==="forbidden")fail("FORBIDDEN");return x;}
 const factory=k=>k==="admission"?createAdmissionDraftService:createDraftService;
 async function submit({bearer,id,kind,draftId,version,lifecycleRevision,baseSha,contentDigest}={}){
  const a=await auth(bearer);if(!valid(id,UUID)||!kindOK(kind)||!valid(draftId,UUID)||!int(version,1,100)||!int(lifecycleRevision,0,1000)||!valid(baseSha,SHA)||!valid(contentDigest,HASH))fail("INVALID_DRAFT");
  const v=await factory(kind)(config).inspectVersion({bearer,id:draftId,version});if(v.status!=="found"||v.baseSha!==baseSha||v.contentDigest!==contentDigest)fail("STALE_EVIDENCE");
  await recheck(bearer,a);if(await readHead()!==baseSha)fail("STALE_BASE");
  const r=await db("select lcm_review_queue.submit($1::uuid,$2::uuid,$3::uuid,$4,$5::uuid,$6::integer,$7::integer,$8,$9) as result",[a.userId,a.sessionId,id,kind,draftId,version,lifecycleRevision,baseSha,contentDigest]);await recheck(bearer,a);
  if(["conflict","duplicate","not_found","reviewer_required"].includes(r.status))return {...flags,status:r.status};
  const m=meta(r);if(r.status!=="submitted"||m.id!==id||m.kind!==kind||m.draftId!==draftId||m.version!==version||m.lifecycleRevision!==lifecycleRevision||m.baseSha!==baseSha||m.contentDigest!==contentDigest||m.reviewerId===a.userId)fail("REVIEW_QUEUE_UNCONFIRMED");
  return {...flags,status:"submitted",...m,stale:await readHead()!==baseSha};
 }
 async function list({bearer}={}){
  const a=await auth(bearer),r=await db("select lcm_review_queue.list($1::uuid,$2::uuid) as result",[a.userId,a.sessionId]);
  if(r.status!=="listed"||!Array.isArray(r.submissions)||r.submissions.length>100)fail("REVIEW_QUEUE_UNCONFIRMED");const h=await readHead();if(!valid(h,SHA))fail("STALE_BASE");
  const submissions=r.submissions.map(x=>{if(!exact(x,[...fields,"relationship"])||!["author","reviewer"].includes(x.relationship)||(x.relationship==="reviewer")!==(x.reviewerId===a.userId))fail("REVIEW_QUEUE_UNCONFIRMED");return {...meta(x),relationship:x.relationship,stale:x.baseSha!==h};});
  await recheck(bearer,a);return {...flags,status:"listed",submissions,limit:100};
 }
 async function inspect({bearer,id}={}){
  const a=await auth(bearer);if(!valid(id,UUID))fail("INVALID_DRAFT");
  const r=await db("select lcm_review_queue.inspect($1::uuid,$2::uuid,$3::uuid) as result",[a.userId,a.sessionId,id]);await recheck(bearer,a);
  if(r.status==="not_found")return {...flags,status:r.status};
  if(!exact(r,["status",...fields,"relationship","payload"])||r.status!=="found"||r.id!==id||!["author","reviewer"].includes(r.relationship)||(r.relationship==="reviewer")!==(r.reviewerId===a.userId))fail("REVIEW_QUEUE_UNCONFIRMED");
  const m=meta(r);if(await readHead()!==m.baseSha)return {...flags,status:"stale",...m,relationship:r.relationship};
  // Reuse the existing validated historical inspection, with one immutable, authorized
  // queue payload as its only query result. Never supply author credentials to the reviewer.
  const expected="select "+(m.kind==="admission"?"lcm_admission_drafts":"lcm_admin_drafts")+".load_version($1::uuid,$2::uuid,$3::uuid,$4::integer) as result";
  const v=await factory(m.kind)({...config,query:async(sql,p)=>{if(sql!==expected||!same(p,[a.userId,a.sessionId,m.draftId,m.version]))fail("FORBIDDEN");return {rows:[{result:r.payload}]};}}).inspectVersion({bearer,id:m.draftId,version:m.version});
  if(v.status!=="found"||v.baseSha!==m.baseSha||v.contentDigest!==m.contentDigest)fail("REVIEW_QUEUE_UNCONFIRMED");
  // Reconfirm assignment after validation; never return content if assignment changed.
  const again=await db("select lcm_review_queue.inspect($1::uuid,$2::uuid,$3::uuid) as result",[a.userId,a.sessionId,id]);await recheck(bearer,a);
  if(!same(again,r))fail("FORBIDDEN");if(await readHead()!==m.baseSha)return {...flags,status:"stale",...m,relationship:r.relationship};
  return {...flags,status:"found",...m,relationship:r.relationship,readOnly:true,inspection:v};
 }
 return Object.freeze({submit,list,inspect});
}
module.exports={createReviewQueue};
