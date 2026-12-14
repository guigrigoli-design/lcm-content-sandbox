"use strict";
// Local synthetic candidate, not a hosted endpoint. No execution journal or remote writer.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs"),{PATHS}=require("./expanded-gate.cjs"),{createInstitutionalProposalRehearsal}=require("./institutional-proposals.cjs"),plan=require("./institutional-read-plan.json");
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const fail=c=>{throw Error(c);},valid=(x,r)=>typeof x==="string"&&r.test(x),pathOK=p=>typeof p==="string"&&Object.hasOwn(PATHS,p),hash=s=>createHash("sha256").update(s).digest("hex");
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const metaKeys=["id","version","baseSha","path","contentDigest","savedAt"];
function metadata(x){
 const m=Object.fromEntries(metaKeys.map(k=>[k,x?.[k]]));
 if(!valid(m.id,UUID)||!Number.isInteger(m.version)||m.version<1||m.version>100||!valid(m.baseSha,SHA)||!pathOK(m.path)||!valid(m.contentDigest,DIGEST)||typeof m.savedAt!=="string"||!Number.isFinite(Date.parse(m.savedAt)))fail("DRAFT_STORE_UNCONFIRMED");
 return m;
}
function createDraftService(config){
 if(!exact(config,["mode","verifySession","readHead","readSnapshot","query"])||config.mode!=="local-test"||![config.verifySession,config.readHead,config.readSnapshot,config.query].every(x=>typeof x==="function"))fail("LOCAL_ONLY");
 const {verifySession,readHead,readSnapshot,query}=config;
 const auth=async bearer=>{if(typeof bearer!=="string"||!bearer||bearer.length>16384)fail("FORBIDDEN");return verifyActor(await verifySession(bearer));};
 const recheck=async(b,a)=>{if(!same(a,await auth(b)))fail("FORBIDDEN");};
 const prep=createInstitutionalProposalRehearsal({mode:"local-test",verifySession,readHead,readSnapshot});
 const flags={syntheticOnly:true,writeEnabled:false,deployEnabled:false};
 async function db(sql,params){let r;try{r=await query(sql,params);}catch{fail("DRAFT_STORE_UNCONFIRMED");}
  if(r?.rows?.length!==1||!r.rows[0]?.result||typeof r.rows[0].result.status!=="string")fail("DRAFT_STORE_UNCONFIRMED");
  const x=r.rows[0].result;if(x.status==="forbidden")fail("FORBIDDEN");return x;
 }
 const request=(baseSha,path,content)=>JSON.stringify({kind:"institutional-editorial-local-request-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",baseSha,path,content});
 async function save({bearer,id,expectedVersion,baseSha,path,content,recovery}={}){
  const a=await auth(bearer);
  if(!valid(id,UUID)||!Number.isInteger(expectedVersion)||expectedVersion<0||expectedVersion>99||!valid(baseSha,SHA)||!pathOK(path)||typeof content!=="string"||Buffer.byteLength(content)>250000)fail("INVALID_DRAFT");
  const p=await prep.prepareEditorial({bearer,raw:request(baseSha,path,content)});
  if(p.actorId!==a.userId||p.baseSha!==baseSha||p.path!==path)fail("FORBIDDEN");
  const canonical=JSON.stringify(p.proposedData),digest=hash(canonical);
  if(Buffer.byteLength(canonical)>250000)fail("INVALID_DRAFT");
  await recheck(bearer,a);if(await readHead()!==baseSha)fail("STALE_BASE");
  const args=[a.userId,a.sessionId,id,expectedVersion,baseSha,path,canonical,digest];
  const r=recovery
    ?await db("select lcm_admin_drafts.recover($1::uuid,$2::uuid,$3::uuid,$4::integer,$5,$6,$7,$8,$9::jsonb) as result",[...args,JSON.stringify(recovery)])
    :await db("select lcm_admin_drafts.save($1::uuid,$2::uuid,$3::uuid,$4::integer,$5,$6,$7,$8) as result",args);
  await recheck(bearer,a);
  if(recovery&&r.status==="duplicate")return {...flags,status:"duplicate"};
  if(["conflict","limit","archived"].includes(r.status))return {...flags,status:r.status};
  if(r.status!=="saved")fail("DRAFT_STORE_UNCONFIRMED");
  const m=metadata(r);if(m.id!==id||m.version!==expectedVersion+1||m.path!==path||m.baseSha!==baseSha||m.contentDigest!==digest)fail("DRAFT_STORE_UNCONFIRMED");
  return {...flags,status:"saved",...m,stale:await readHead()!==baseSha};
 }
 async function list({bearer}={}){
  const a=await auth(bearer),r=await db("select lcm_admin_drafts.list($1::uuid,$2::uuid) as result",[a.userId,a.sessionId]);
  if(r.status!=="listed"||!Array.isArray(r.drafts)||r.drafts.length>50)fail("DRAFT_STORE_UNCONFIRMED");
  const head=await readHead();if(!valid(head,SHA))fail("STALE_BASE");const drafts=r.drafts.map(x=>{if(!exact(x,metaKeys))fail("DRAFT_STORE_UNCONFIRMED");const m=metadata(x);return {...m,stale:m.baseSha!==head};});
  await recheck(bearer,a);return {...flags,status:"listed",drafts};
 }
 async function readDraft({bearer,id}={},version=null){
  const a=await auth(bearer);if(!valid(id,UUID)||version!==null&&(!Number.isInteger(version)||version<1||version>100))fail("INVALID_DRAFT");
  const r=version===null?await db("select lcm_admin_drafts.load($1::uuid,$2::uuid,$3::uuid) as result",[a.userId,a.sessionId,id]):await db("select lcm_admin_drafts.load_version($1::uuid,$2::uuid,$3::uuid,$4::integer) as result",[a.userId,a.sessionId,id,version]);
  await recheck(bearer,a);if(r.status==="not_found")return {...flags,status:"not_found"};
  if(r.status!=="found")fail("DRAFT_STORE_UNCONFIRMED");
  const m=metadata(r);if(m.id!==id||version!==null&&m.version!==version||typeof r.content!=="string"||Buffer.byteLength(r.content)>250000||hash(r.content)!==m.contentDigest)fail("DRAFT_STORE_UNCONFIRMED");
  if(await readHead()!==m.baseSha)return {...flags,status:"stale",...m};
  const p=await prep.prepareEditorial({bearer,raw:request(m.baseSha,m.path,r.content)});
  if(p.actorId!==a.userId||JSON.stringify(p.proposedData)!==r.content)fail("DRAFT_STORE_UNCONFIRMED");
  await recheck(bearer,a);if(await readHead()!==m.baseSha)return {...flags,status:"stale",...m};
  return {...flags,status:"found",...m,content:r.content,requiresHumanReview:true};
 }
 async function load(input){return readDraft(input);}
 async function inspectVersion({bearer,id,version}={}){if(!Number.isInteger(version)||version<1||version>100)fail("INVALID_DRAFT");return {...await readDraft({bearer,id},version),historical:true,readOnly:true};}
 async function recoveryHistory({bearer}={}){
  const a=await auth(bearer);
  const r=await db("select lcm_admin_drafts.recovery_history($1::uuid,$2::uuid) as result",[a.userId,a.sessionId]);
  await recheck(bearer,a);
  if(r.status!=="listed"||!Array.isArray(r.links)||r.links.length>50)fail("DRAFT_STORE_UNCONFIRMED");
  return r.links;
 }
 return Object.freeze({save,list,load,inspectVersion,recoveryHistory});
}
module.exports={createDraftService};
