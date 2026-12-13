"use strict";
// Synthetic browser store, or explicit disposable PostgreSQL query adapter.
const {createDraftService}=require("../content-review/draft-service.cjs"),{createDraftHandler}=require("../content-review/draft-http-local.cjs"),{createDraftLifecycle}=require("../content-review/draft-lifecycle.cjs"),{createLifecycleHandler}=require("../content-review/draft-lifecycle-http-local.cjs");
function create(config,{admission=false,queryOverride=null}={}){
 const rows=new Map(),field=admission?"studentDigest":"path",meta=({content,...r})=>r;
 const latest=d=>d.versions.at(-1);
 async function query(sql,p){
  const key=p[0]+":"+p[2],d=rows.get(key),op=sql.match(/\.([a-z_]+)\(/)?.[1];let result;
  const own=[...rows].filter(([k])=>k.startsWith(p[0]+":")).map(([,r])=>r);
  if(op==="save"){
   if(d?.archived)result={status:"archived"};
   else if((d?latest(d).version:0)!==p[3]||d&&(latest(d).baseSha!==p[4]||latest(d)[field]!==p[5]))result={status:"conflict"};
   else if(!d&&own.length>=50)result={status:"limit"};
   else{const r={id:p[2],version:p[3]+1,baseSha:p[4],[field]:p[5],content:p[6],contentDigest:p[7],savedAt:new Date().toISOString()},item=d||{versions:[],events:[],archived:false,lifecycleRevision:0};item.versions.push(r);rows.set(key,item);result={status:"saved",...meta(r)};}
  }else if(op==="load"||op==="load_version"){
   const r=op==="load_version"?d?.versions.find(x=>x.version===p[3]):d&&!d.archived?latest(d):null;result=r?{status:"found",...r}:{status:"not_found"};
  }else if(op==="list"||op==="catalog"){
   result={status:"listed",drafts:own.filter(x=>op==="catalog"||!x.archived).map(x=>({...meta(latest(x)),...(op==="catalog"?{archived:x.archived,lifecycleRevision:x.lifecycleRevision}:{})}))};
  }else if(op==="history"){
   if(!d)result={status:"not_found"};
   else{const r=latest(d);result={status:"found",id:r.id,baseSha:r.baseSha,[field]:r[field],archived:d.archived,lifecycleRevision:d.lifecycleRevision,versions:d.versions.slice().reverse().map(({version,savedAt,contentDigest})=>({version,savedAt,contentDigest})),events:d.events.slice().reverse()};}
  }else if(op==="set_archived"){
   if(!d)result={status:"not_found"};
   else if(latest(d).version!==p[3]||d.lifecycleRevision!==p[4])result={status:"conflict"};
   else{const changed=d.archived!==p[5];if(changed){d.archived=p[5];d.lifecycleRevision++;d.events.push({revision:d.lifecycleRevision,version:p[3],archived:d.archived,changedAt:new Date().toISOString()});}result={status:changed?"changed":"unchanged",id:p[2],version:p[3],archived:d.archived,lifecycleRevision:d.lifecycleRevision};}
  }else throw Error("UNSUPPORTED_FIXTURE_QUERY");
  return {rows:[{result}]};
 }
 const factory=admission?require("../content-review/admission-draft-service.cjs").createAdmissionDraftService:createDraftService,handler=admission?require("../content-review/admission-draft-http-local.cjs").createAdmissionDraftHandler:createDraftHandler;
 const deps={mode:config.mode,verifySession:config.verifySession,readHead:config.readHead,query:queryOverride||query},kind=admission?"admission":"editorial";
 const drafts=factory({...deps,readSnapshot:config.readSnapshot}),lifecycle=createDraftLifecycle({...deps,kind});
 const ordinary=handler({origin:config.origin,drafts}),life=createLifecycleHandler({origin:config.origin,drafts,lifecycle,kind});
 return req=>["catalog","history","inspect","archive"].includes(new URL(req.url).pathname.split("/").at(-1))?life(req):ordinary(req);
}
module.exports={create};
