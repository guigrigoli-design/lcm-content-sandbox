"use strict";
// Explicit local-only lifecycle service. No deletion, execution or remote writes.
const {verifyActor}=require("./gate.cjs"),{isDeepStrictEqual:same}=require("node:util"),{PATHS}=require("./expanded-gate.cjs");
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,HASH=/^[a-f0-9]{64}$/;
const valid=(v,r)=>typeof v==="string"&&r.test(v),integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max,date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const fail=c=>{throw Error(c);},exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const flags={syntheticOnly:true,writeEnabled:false,deployEnabled:false};
function createDraftLifecycle({mode,kind,verifySession,readHead,query}={}){
 if(mode!=="local-test"||!["editorial","admission"].includes(kind)||![verifySession,readHead,query].every(f=>typeof f==="function"))fail("LOCAL_ONLY");
 const admission=kind==="admission",schema=admission?"lcm_admission_drafts":"lcm_admin_drafts",field=admission?"studentDigest":"path";
 const auth=async b=>{if(typeof b!=="string"||!b||b.length>16384)fail("FORBIDDEN");return verifyActor(await verifySession(b));};
 const recheck=async(b,a)=>{if(!same(a,await auth(b)))fail("FORBIDDEN");};
 async function db(op,a,p=[]){const sig={catalog:"$1::uuid,$2::uuid",history:"$1::uuid,$2::uuid,$3::uuid",set_archived:"$1::uuid,$2::uuid,$3::uuid,$4::integer,$5::integer,$6::boolean"}[op];let r;try{r=await query("select "+schema+"."+op+"("+sig+") as result",[a.userId,a.sessionId,...p]);}catch{fail("DRAFT_STORE_UNCONFIRMED");}if(r?.rows?.length!==1||typeof r.rows[0]?.result?.status!=="string")fail("DRAFT_STORE_UNCONFIRMED");const x=r.rows[0].result;if(x.status==="forbidden")fail("FORBIDDEN");return x;}
 const stateKeys=["id","baseSha",field,"archived","lifecycleRevision"],verKeys=["version","savedAt","contentDigest"];
 function state(x){if(!valid(x.id,UUID)||!valid(x.baseSha,SHA)||!(admission?valid(x[field],HASH):typeof x[field]==="string"&&Object.hasOwn(PATHS,x[field]))||typeof x.archived!=="boolean"||!integer(x.lifecycleRevision,0,1000))fail("DRAFT_STORE_UNCONFIRMED");}
 function version(x){if(!integer(x.version,1,100)||!date(x.savedAt)||!valid(x.contentDigest,HASH))fail("DRAFT_STORE_UNCONFIRMED");}
 async function head(){const h=await readHead();if(!valid(h,SHA))fail("STALE_BASE");return h;}
 async function catalog({bearer}={}){const a=await auth(bearer),r=await db("catalog",a);if(r.status!=="listed"||!Array.isArray(r.drafts)||r.drafts.length>50)fail("DRAFT_STORE_UNCONFIRMED");const h=await head();const drafts=r.drafts.map(x=>{if(!exact(x,[...stateKeys,...verKeys]))fail("DRAFT_STORE_UNCONFIRMED");state(x);version(x);return {...x,stale:x.baseSha!==h};});await recheck(bearer,a);return {...flags,status:"listed",drafts};}
 async function history({bearer,id}={}){const a=await auth(bearer);if(!valid(id,UUID))fail("INVALID_DRAFT");const r=await db("history",a,[id]);await recheck(bearer,a);if(r.status==="not_found")return {...flags,status:r.status};
  if(!exact(r,["status",...stateKeys,"versions","events"])||r.status!=="found"||r.id!==id||!Array.isArray(r.versions)||r.versions.length<1||r.versions.length>100||!Array.isArray(r.events)||r.events.length>1000)fail("DRAFT_STORE_UNCONFIRMED");state(r);
  for(let i=0;i<r.versions.length;i++){const v=r.versions[i];if(!exact(v,verKeys)||v.version!==r.versions.length-i)fail("DRAFT_STORE_UNCONFIRMED");version(v);}
  if(r.events.length!==r.lifecycleRevision||r.archived!==(r.lifecycleRevision%2===1))fail("DRAFT_STORE_UNCONFIRMED");
  for(let i=0;i<r.events.length;i++){const e=r.events[i];if(!exact(e,["revision","version","archived","changedAt"])||e.revision!==r.lifecycleRevision-i||!integer(e.version,1,r.versions.length)||e.archived!==(e.revision%2===1)||!date(e.changedAt))fail("DRAFT_STORE_UNCONFIRMED");}
  const h=await head();await recheck(bearer,a);return {...flags,...r,stale:r.baseSha!==h};
 }
 async function setArchived({bearer,id,expectedVersion,expectedRevision,archived}={}){const a=await auth(bearer);if(!valid(id,UUID)||!integer(expectedVersion,1,100)||!integer(expectedRevision,0,1000)||typeof archived!=="boolean")fail("INVALID_DRAFT");
  const r=await db("set_archived",a,[id,expectedVersion,expectedRevision,archived]);await recheck(bearer,a);
  if(["conflict","limit","not_found"].includes(r.status))return {...flags,status:r.status};
  if(!exact(r,["status","id","version","lifecycleRevision","archived"])||!["changed","unchanged"].includes(r.status)||r.id!==id||r.version!==expectedVersion||r.lifecycleRevision!==expectedRevision+(r.status==="changed"?1:0)||r.archived!==archived)fail("DRAFT_STORE_UNCONFIRMED");return {...flags,...r};
 }
 return Object.freeze({catalog,history,setArchived});
}
module.exports={createDraftLifecycle};
