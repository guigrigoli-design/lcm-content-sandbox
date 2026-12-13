"use strict";
// Local synthetic candidate, not a hosted endpoint. No execution journal or remote writer.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs"),{PATHS}=require("./expanded-gate.cjs"),{createInstitutionalProposalRehearsal}=require("./institutional-proposals.cjs"),plan=require("./institutional-read-plan.json");
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const fail=c=>{throw Error(c);},valid=(x,r)=>typeof x==="string"&&r.test(x),pathOK=p=>valid(p,DIGEST),hash=s=>createHash("sha256").update(s).digest("hex");
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const metaKeys=["id","version","baseSha","studentDigest","contentDigest","savedAt"];
function metadata(x){
 const m=Object.fromEntries(metaKeys.map(k=>[k,x?.[k]]));
 if(!valid(m.id,UUID)||!Number.isInteger(m.version)||m.version<1||m.version>100||!valid(m.baseSha,SHA)||!pathOK(m.studentDigest)||!valid(m.contentDigest,DIGEST)||typeof m.savedAt!=="string"||!Number.isFinite(Date.parse(m.savedAt)))fail("DRAFT_STORE_UNCONFIRMED");
 return m;
}
function createAdmissionDraftService(config){
 if(!exact(config,["mode","verifySession","readHead","readSnapshot","query"])||config.mode!=="local-test"||![config.verifySession,config.readHead,config.readSnapshot,config.query].every(x=>typeof x==="function"))fail("LOCAL_ONLY");
 const {verifySession,readHead,readSnapshot,query}=config;
 const auth=async bearer=>{if(typeof bearer!=="string"||!bearer||bearer.length>16384)fail("FORBIDDEN");return verifyActor(await verifySession(bearer));};
 const recheck=async(b,a)=>{if(!same(a,await auth(b)))fail("FORBIDDEN");};
 const prep=createInstitutionalProposalRehearsal({mode:"local-test",verifySession,readHead,readSnapshot});
 const flags={syntheticOnly:true,writeEnabled:false,deployEnabled:false,admissionEffective:false,atomicFilesRequired:true};
 async function db(sql,params){let r;try{r=await query(sql,params);}catch{fail("DRAFT_STORE_UNCONFIRMED");}
  if(r?.rows?.length!==1||!r.rows[0]?.result||typeof r.rows[0].result.status!=="string")fail("DRAFT_STORE_UNCONFIRMED");
  const x=r.rows[0].result;if(x.status==="forbidden")fail("FORBIDDEN");return x;
 }
 const selection=x=>{
  if(!exact(x,["index","studentDigest","domain_id","role","photo"])||!Number.isSafeInteger(x.index)||x.index<0||!valid(x.studentDigest,DIGEST)||![1,2,3].includes(x.domain_id)||!exact(x.role,["pt","en","es"])||!Object.values(x.role).every(v=>typeof v==="string"&&v.length>0&&v.length<=300)||typeof x.photo!=="string"||x.photo.length>300)fail("INVALID_DRAFT");
  return {index:x.index,studentDigest:x.studentDigest,domain_id:x.domain_id,role:Object.fromEntries(["pt","en","es"].map(k=>[k,x.role[k]])),photo:x.photo};
 };
 const request=(baseSha,input)=>JSON.stringify({kind:"institutional-admission-local-request-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",baseSha,...input});
 const evidence=p=>{
  const files=["data_ic.json","data_researchers.json"];
  if(p.atomicFilesRequired!==true||p.admissionEffective!==false||p.requiresHumanReview!==true||!exact(p.proposedFiles,files))fail("INVALID_DRAFT");
  return {history:p.history,counts:p.counts,changes:p.changes,fileDigests:Object.fromEntries(files.map(k=>[k,hash(JSON.stringify(p.proposedFiles[k]))]))};
 };
 async function save({bearer,id,expectedVersion,baseSha,input}={}){
  const a=await auth(bearer);
  if(!valid(id,UUID)||!Number.isInteger(expectedVersion)||expectedVersion<0||expectedVersion>99||!valid(baseSha,SHA))fail("INVALID_DRAFT");
  const chosen=selection(input),p=await prep.prepareAdmission({bearer,raw:request(baseSha,chosen)});
  if(p.actorId!==a.userId||p.baseSha!==baseSha||p.history.studentDigest!==chosen.studentDigest)fail("FORBIDDEN");
  const canonical=JSON.stringify({input:chosen,evidence:evidence(p)}),digest=hash(canonical);
  if(Buffer.byteLength(canonical)>65536)fail("INVALID_DRAFT");
  await recheck(bearer,a);if(await readHead()!==baseSha)fail("STALE_BASE");
  const r=await db("select lcm_admission_drafts.save($1::uuid,$2::uuid,$3::uuid,$4::integer,$5,$6,$7,$8) as result",[a.userId,a.sessionId,id,expectedVersion,baseSha,chosen.studentDigest,canonical,digest]);
  await recheck(bearer,a);
  if(["conflict","limit","archived"].includes(r.status))return {...flags,status:r.status};
  if(r.status!=="saved")fail("DRAFT_STORE_UNCONFIRMED");
  const m=metadata(r);if(m.id!==id||m.version!==expectedVersion+1||m.studentDigest!==chosen.studentDigest||m.baseSha!==baseSha||m.contentDigest!==digest)fail("DRAFT_STORE_UNCONFIRMED");
  return {...flags,status:"saved",...m,stale:await readHead()!==baseSha};
 }
 async function list({bearer}={}){
  const a=await auth(bearer),r=await db("select lcm_admission_drafts.list($1::uuid,$2::uuid) as result",[a.userId,a.sessionId]);
  if(r.status!=="listed"||!Array.isArray(r.drafts)||r.drafts.length>50)fail("DRAFT_STORE_UNCONFIRMED");
  const head=await readHead();if(!valid(head,SHA))fail("STALE_BASE");const drafts=r.drafts.map(x=>{if(!exact(x,metaKeys))fail("DRAFT_STORE_UNCONFIRMED");const m=metadata(x);return {...m,stale:m.baseSha!==head};});
  await recheck(bearer,a);return {...flags,status:"listed",drafts};
 }
 async function readDraft({bearer,id}={},version=null){
  const a=await auth(bearer);if(!valid(id,UUID)||version!==null&&(!Number.isInteger(version)||version<1||version>100))fail("INVALID_DRAFT");
  const r=version===null?await db("select lcm_admission_drafts.load($1::uuid,$2::uuid,$3::uuid) as result",[a.userId,a.sessionId,id]):await db("select lcm_admission_drafts.load_version($1::uuid,$2::uuid,$3::uuid,$4::integer) as result",[a.userId,a.sessionId,id,version]);
  await recheck(bearer,a);if(r.status==="not_found")return {...flags,status:"not_found"};
  if(r.status!=="found")fail("DRAFT_STORE_UNCONFIRMED");
  const m=metadata(r);if(m.id!==id||version!==null&&m.version!==version||typeof r.content!=="string"||Buffer.byteLength(r.content)>65536||hash(r.content)!==m.contentDigest)fail("DRAFT_STORE_UNCONFIRMED");
  if(await readHead()!==m.baseSha)return {...flags,status:"stale",...m};
  let saved;try{saved=JSON.parse(r.content);}catch{fail("DRAFT_STORE_UNCONFIRMED");}
  if(!exact(saved,["input","evidence"]))fail("DRAFT_STORE_UNCONFIRMED");
  const chosen=selection(saved.input);if(chosen.studentDigest!==m.studentDigest)fail("DRAFT_STORE_UNCONFIRMED");
  const p=await prep.prepareAdmission({bearer,raw:request(m.baseSha,chosen)});
  if(p.actorId!==a.userId||p.baseSha!==m.baseSha||!same(evidence(p),saved.evidence))fail("DRAFT_STORE_UNCONFIRMED");
  await recheck(bearer,a);if(await readHead()!==m.baseSha)return {...flags,status:"stale",...m};
  return {...flags,status:"found",...m,input:chosen,proposal:p,requiresHumanReview:true};
 }
 async function load(input){return readDraft(input);}
 async function inspectVersion({bearer,id,version}={}){if(!Number.isInteger(version)||version<1||version>100)fail("INVALID_DRAFT");return {...await readDraft({bearer,id},version),historical:true,readOnly:true};}
 return Object.freeze({save,list,load,inspectVersion});
}
module.exports={createAdmissionDraftService};
