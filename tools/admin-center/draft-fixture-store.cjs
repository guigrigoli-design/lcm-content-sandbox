"use strict";
// Browser fixture only: process-memory query adapter, no real data or credentials.
const {createDraftService}=require("../content-review/draft-service.cjs"),{createDraftHandler}=require("../content-review/draft-http-local.cjs");
function create(config,{admission=false,queryOverride=null}={}){
 const rows=new Map(),field=admission?"studentDigest":"path";
 async function query(sql,p){const key=p[0]+":"+p[2];let result;
  if(sql.includes(".save(")){const old=rows.get(key);if((old?.version||0)!==p[3]||old&&(old.baseSha!==p[4]||old[field]!==p[5]))result={status:"conflict"};else{const r={id:p[2],version:p[3]+1,baseSha:p[4],[field]:p[5],content:p[6],contentDigest:p[7],savedAt:new Date().toISOString()};rows.set(key,r);const {content,...m}=r;result={status:"saved",...m};}}
  else if(sql.includes(".load(")){const r=rows.get(key);result=r?{status:"found",...r}:{status:"not_found"};}
  else{result={status:"listed",drafts:[...rows].filter(([k])=>k.startsWith(p[0]+":")).map(([,r])=>{const {content,...m}=r;return m;})};}
  return {rows:[{result}]};
 }
 const factory=admission?require("../content-review/admission-draft-service.cjs").createAdmissionDraftService:createDraftService,handler=admission?require("../content-review/admission-draft-http-local.cjs").createAdmissionDraftHandler:createDraftHandler;
 return handler({origin:config.origin,drafts:factory({mode:config.mode,verifySession:config.verifySession,readHead:config.readHead,readSnapshot:config.readSnapshot,query:queryOverride||query})});
}
module.exports={create};
