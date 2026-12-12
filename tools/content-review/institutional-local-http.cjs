"use strict";
// Local contract rehearsal only; no listener, external transport, journal or remote writer.
const {isDeepStrictEqual:same}=require("node:util");
const {createAdminHandler}=require("./admin-http.cjs"),{verifyActor}=require("./gate.cjs");
const {createCenter}=require("../admin-center/model.cjs");
const {createInstitutionalProposalRehearsal}=require("./institutional-proposals.cjs");
const plan=require("./institutional-read-plan.json");
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const allowed=new Set(["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare"]);
function createInstitutionalLocalHttp(config){
 if(!exact(config,["mode","origin","verifySession","readHead","readSnapshot"])||config.mode!=="local-test")throw Error("LOCAL_ONLY");
 const {origin,verifySession,readHead,readSnapshot}=config,u=new URL(origin);
 if(u.origin!==origin||u.protocol!=="http:"||u.hostname!=="127.0.0.1"||!u.port)throw Error("LOCAL_ONLY");
 const proposals=createInstitutionalProposalRehearsal({mode:config.mode,verifySession,readHead,readSnapshot});
 const handler=createAdminHandler({origin,enableDraftWrites:false,service:{async invoke(op,input){
  if(op==="prepare")return proposals.prepareEditorial(input);
  if(op==="prepareAdmission")return proposals.prepareAdmission(input);
  if(op!=="snapshot")throw Error("FORBIDDEN");
  const who=verifyActor(await verifySession(input.bearer)),sha=await readHead();
  if(typeof sha!=="string"||!/^[a-f0-9]{40}$/.test(sha)||sha===plan.revision)throw Error("STALE_BASE");
  const s=await readSnapshot(sha);
  if(!exact(s,["kind","repository","repositoryId","stage","schema","sha","data","assets"])||s.kind!=="institutional-local-migrated-snapshot-v1"||s.repository!==plan.repository||s.repositoryId!==plan.repositoryId||s.stage!=="local-rehearsal"||s.schema!=="three-domains-v1"||s.sha!==sha)throw Error("INVALID_CONTENT");
  const center=createCenter({data:s.data,assets:s.assets});
  const data=center.snapshot(),assets=center.assets();
  if(!same(who,verifyActor(await verifySession(input.bearer))))throw Error("FORBIDDEN");
  if(await readHead()!==sha)throw Error("STALE_BASE");
  return {kind:s.kind,repository:s.repository,repositoryId:s.repositoryId,stage:s.stage,schema:s.schema,sha,data,assets,syntheticOnly:true,writeEnabled:false,deployEnabled:false};
 }}});
 return async req=>{
  let url;try{url=new URL(req.url);}catch{}
  if(!url||url.origin!==origin||!allowed.has(url.pathname))return new Response(JSON.stringify({ok:false,error:"NOT_FOUND"}),{status:404,headers:{"Content-Type":"application/json","Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
  return handler(req);
 };
}
module.exports={createInstitutionalLocalHttp};
