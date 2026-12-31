"use strict";
// Observation-only. No HTTP client, token, merge, upload, promote or rollback executor.
const {createHash}=require("node:crypto");
const {isDeepStrictEqual:eq}=require("node:util");
const P=Object.freeze({
 repository:"guigrigoli-design/lcm-content-sandbox",worker:"lcm-release-sandbox",
 pr:149,base:"dev/03g18g-rehearsal-base",head:"dev/03g18g-rehearsal-proposal",
 baseSha:"fd28e1987b99965446378ce759eea5b08e5271fc",headSha:"260589a20c91a4f7b8d18309d3610a76b00ba584",mergeSha:"13ad4746c4051ed46cf5fdc61cac1923c1361d6a",
 path:"03g18g/worker.mjs",blob:"780e69f07052b056842a6d8ac8107f68f263b2c0",
 bytes:820,digest:"c47b9a429908f66bc51f2df1f07a76486f430fe289c92b3b663f4ff3462ec765",
 baseline:"ab49ab34-ff16-492a-9ef1-a4c2a56393f1",candidate:"41158c47-7a88-4b24-aebe-84c22213e434"
});
const SHA256=b=>createHash("sha256").update(b).digest("hex");
const gitBlob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const outcome=(status,reason,extra={})=>({status,reason,...extra,publication:"BLOCKED",mutationAllowed:false,retryAllowed:false});
function checkBytes(raw){need(raw.length===P.bytes&&SHA256(raw)===P.digest&&gitBlob(raw)===P.blob,"BYTE_DIGEST_MISMATCH");}
function verifyMerge(repo,o){
 try{
  const a=o.pr;
  need(repo===P.repository&&a.number===P.pr&&a.head_repo_full_name===P.repository&&a.base===P.base&&a.head===P.head,"SCOPE_MISMATCH");
  need(a.base_sha===P.baseSha&&a.head_sha===P.headSha,"BASE_OR_HEAD_DRIFT");
  // An open PR can have a merge_commit_sha representing only the test merge.
  if(a.merged!==true||a.draft!==false||a.state!=="closed")return outcome("RECONCILIATION_REQUIRED","MERGE_NOT_PROVEN");
  need(a.merge_commit_sha===P.mergeSha&&a.changed_files===1,"MERGE_SHA_OR_SCOPE_MISMATCH");
  const h=o.proposalComparison,b=o.baseComparison;
  need(h.base===P.headSha&&h.head===P.mergeSha&&h.status==="ahead"&&h.ahead_by===1&&h.behind_by===0&&h.merge_base===P.headSha&&eq(h.files,[]),"MERGED_TREE_NOT_PROVEN_EQUAL");
  need(b.base===P.baseSha&&b.head===P.mergeSha&&b.status==="ahead"&&b.ahead_by===2&&b.behind_by===0&&b.merge_base===P.baseSha&&eq(b.files,[{filename:P.path,status:"modified",changes:2}]),"UNEXPECTED_FILE_CHANGE");
  for(const f of [o.proposalFile,o.mergedFile]){need(f.sha===P.blob&&typeof f.content==="string","FILE_BLOB_MISMATCH");checkBytes(Buffer.from(f.content));}
  need(o.reviews===0,"REVIEW_OBSERVATION_CHANGED");
  return outcome("OBSERVED_TECHNICAL_MERGE","EXACT_SYNTHETIC_MERGE_AND_ARTIFACT",{mergeSha:P.mergeSha,independentReview:false});
 }catch(e){return outcome("RECONCILIATION_REQUIRED",e.message);}
}
function verifyVersion(worker,response){
 try{
  need(worker===P.worker,"WORKER_SCOPE_MISMATCH");
  need(response.httpStatus===200&&response.body.success===true&&eq(response.body.errors,[]),"API_RESPONSE_UNCERTAIN");
  const v=response.body.result;
  need(v.id===P.candidate&&v.main_module==="worker.js"&&Array.isArray(v.modules)&&v.modules.length===1,"VERSION_OR_MODULE_INVENTORY_MISMATCH");
  const m=v.modules[0];need(m.name==="worker.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string"&&m.content_base64.length<=10000,"MODULE_FORMAT_MISMATCH");
  const raw=Buffer.from(m.content_base64,"base64");need(raw.toString("base64")===m.content_base64,"BASE64_NONCANONICAL");checkBytes(raw);
  // Same bytes and UUID justify version reuse, not attribution of a fresh upload.
  return outcome("OBSERVED_VERSION","REUSE_EXISTING_VERSION_ONLY",{versionId:v.id,newUploadProven:false});
 }catch(e){return outcome("RECONCILIATION_REQUIRED",e.message);}
}
// Readback of deployment history alone does not establish causality.
// Only match a previously acknowledged, externally obtained ID; after timeout
// without an ID, freeze even if the exact desired traffic appears.
function verifyDeployment(worker,stage,journal,response){
 try{
  need(worker===P.worker&&["promote","rollback"].includes(stage),"SCOPE_MISMATCH");
  need(uuid(journal.beforeDeploymentId)&&journal.beforeVersionId===(stage==="promote"?P.baseline:P.candidate),"PRIOR_DEPLOYMENT_NOT_PINNED");
  need(response.httpStatus===200&&response.body.success===true&&eq(response.body.errors,[]),"API_RESPONSE_UNCERTAIN");
  const rows=response.body.result.deployments;
  need(Array.isArray(rows)&&rows.length>=2&&rows.length<=100&&rows.every(d=>uuid(d.id))&&new Set(rows.map(d=>d.id)).size===rows.length,"DEPLOYMENT_HISTORY_UNCERTAIN");
  const [latest,previous]=rows;
  need(previous.id===journal.beforeDeploymentId&&previous.strategy==="percentage"&&eq(previous.versions,[{version_id:journal.beforeVersionId,percentage:100}]),"CONCURRENT_OR_UNEXPECTED_DEPLOYMENT");
  const target=stage==="promote"?P.candidate:P.baseline;
  need(latest.strategy==="percentage"&&eq(latest.versions,[{version_id:target,percentage:100}]),"TARGET_TRAFFIC_NOT_PROVEN");
  // An ID from the acknowledged operation is necessary; annotations alone are not trusted.
  if(!uuid(journal.acknowledgedDeploymentId))return outcome("RECONCILIATION_REQUIRED","TARGET_OBSERVED_BUT_EFFECT_UNATTRIBUTED",{targetObserved:true});
  need(latest.id===journal.acknowledgedDeploymentId&&latest.id!==previous.id,"DEPLOYMENT_ID_MISMATCH");
  return outcome("OBSERVED_DEPLOYMENT","ACKNOWLEDGED_ID_AND_EXACT_TRAFFIC",{deploymentId:latest.id,versionId:target});
 }catch(e){return outcome("RECONCILIATION_REQUIRED",e.message);}
}
function classifyWriteAttempt({transportStatus}={}){
 // No HTTP error or timeout constitutes affirmative proof that no external effect occurred.
 const reason=typeof transportStatus==="number"?"HTTP_"+transportStatus:"NO_CONFIRMED_RESPONSE";
 return outcome("RECONCILIATION_REQUIRED",reason);
}
function authorizeMergeAttempt({repository,base,actor,pr}={}){
 // No execution capability in this package: specifically deny the app and protected branches.
 if(repository!==P.repository||base==="main"||base!==P.base||actor==="integration-app"||pr!==P.pr)
  return outcome("DENIED","UNAUTHORIZED_TARGET_OR_IDENTITY");
 return outcome("DENIED","OBSERVATION_ONLY_NO_MUTATION_CAPABILITY");
}
module.exports={P,verifyMerge,verifyVersion,verifyDeployment,classifyWriteAttempt,authorizeMergeAttempt};
