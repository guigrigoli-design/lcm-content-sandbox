"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {P,verifyMerge,verifyVersion,verifyDeployment,classifyWriteAttempt,authorizeMergeAttempt}=require("./reconcile.cjs");
const capture=require("./observed-github.json");
const clone=x=>structuredClone(x);
function blocked(x,reason){assert.equal(x.status,"RECONCILIATION_REQUIRED");assert.equal(x.reason,reason);assert.equal(x.retryAllowed,false);assert.equal(x.publication,"BLOCKED");assert.equal(x.mutationAllowed,false);}
test("fresh GitHub connector capture matches exact synthetic merge and content",()=>{
 const v=verifyMerge(capture.repository,capture.merge);assert.equal(v.status,"OBSERVED_TECHNICAL_MERGE");assert.equal(v.independentReview,false);assert.equal(v.mutationAllowed,false);
});
test("actual draft PR #148 denied before merge endpoint",()=>assert.equal(authorizeMergeAttempt({repository:P.repository,base:capture.control.base,actor:"integration-app",pr:capture.control.number}).status,"DENIED"));
test("test merge SHA of an unmerged PR not mistaken for merged",()=>{const c=clone(capture.merge);c.pr.merged=false;c.pr.draft=true;c.pr.state="open";blocked(verifyMerge(P.repository,c),"MERGE_NOT_PROVEN");});
for(const [name,mutate,reason] of [
 ["wrong repository",c=>c.pr.head_repo_full_name="other/repo","SCOPE_MISMATCH"],
 ["main target",c=>c.pr.base="main","SCOPE_MISMATCH"],
 ["stale head",c=>c.pr.head_sha=c.pr.base_sha,"BASE_OR_HEAD_DRIFT"],
 ["stale base",c=>c.pr.base_sha=c.pr.head_sha,"BASE_OR_HEAD_DRIFT"],
 ["wrong merge",c=>c.pr.merge_commit_sha=c.pr.head_sha,"MERGE_SHA_OR_SCOPE_MISMATCH"],
 ["extra file",c=>c.baseComparison.files.push({filename:"x"}),"UNEXPECTED_FILE_CHANGE"],
 ["different merged tree",c=>c.proposalComparison.files.push({filename:"x"}),"MERGED_TREE_NOT_PROVEN_EQUAL"],
 ["changed bytes",c=>c.mergedFile.content+="x","BYTE_DIGEST_MISMATCH"],
 ["changed blob",c=>c.proposalFile.sha="x","FILE_BLOB_MISMATCH"],
 ["unexpected review count",c=>c.reviews=1,"REVIEW_OBSERVATION_CHANGED"]]){
 test("merge: "+name,()=>{const c=clone(capture.merge);mutate(c);blocked(verifyMerge(P.repository,c),reason);});
}
const version=()=>({httpStatus:200,body:{success:true,errors:[],result:{id:P.candidate,main_module:"worker.js",modules:[{name:"worker.js",content_type:"application/javascript+module",content_base64:Buffer.from(capture.merge.mergedFile.content).toString("base64")}]}}});
test("mock Cloudflare documented version envelope permits existing version reuse, not upload proof",()=>{const v=verifyVersion(P.worker,version());assert.equal(v.status,"OBSERVED_VERSION");assert.equal(v.newUploadProven,false);assert.equal(v.retryAllowed,false);});
for(const [name,mutate,reason] of [
 ["HTTP 404",v=>v.httpStatus=404,"API_RESPONSE_UNCERTAIN"],
 ["API error",v=>v.body.errors=[{code:1000}],"API_RESPONSE_UNCERTAIN"],
 ["wrong version",v=>v.body.result.id=P.baseline,"VERSION_OR_MODULE_INVENTORY_MISMATCH"],
 ["extra module",v=>v.body.result.modules.push({}),"VERSION_OR_MODULE_INVENTORY_MISMATCH"],
 ["invalid base64",v=>v.body.result.modules[0].content_base64+="!","BASE64_NONCANONICAL"],
 ["wrong bytes",v=>v.body.result.modules[0].content_base64=Buffer.from("bad").toString("base64"),"BYTE_DIGEST_MISMATCH"]]){
 test("version: "+name,()=>{const v=version();mutate(v);blocked(verifyVersion(P.worker,v),reason);});
}
test("worker scope denies other Worker",()=>blocked(verifyVersion("lcm-eceme-prod",version()),"WORKER_SCOPE_MISMATCH"));
const id=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
function deployment(stage){const before=stage==="promote"?P.baseline:P.candidate,target=stage==="promote"?P.candidate:P.baseline;return {journal:{beforeDeploymentId:id(1),beforeVersionId:before,acknowledgedDeploymentId:id(2)},response:{httpStatus:200,body:{success:true,errors:[],result:{deployments:[{id:id(2),strategy:"percentage",versions:[{version_id:target,percentage:100}]},{id:id(1),strategy:"percentage",versions:[{version_id:before,percentage:100}]}]}}}};}
for(const stage of ["promote","rollback"]){
 test(stage+" with pinned acknowledgement and exact latest allocation",()=>{const d=deployment(stage);const v=verifyDeployment(P.worker,stage,d.journal,d.response);assert.equal(v.status,"OBSERVED_DEPLOYMENT");assert.equal(v.mutationAllowed,false);});
 test(stage+" with timeout and no acknowledgement, even if active target observed",()=>{const d=deployment(stage);delete d.journal.acknowledgedDeploymentId;blocked(verifyDeployment(P.worker,stage,d.journal,d.response),"TARGET_OBSERVED_BUT_EFFECT_UNATTRIBUTED");});
}
for(const [name,mutate,reason] of [
 ["split traffic",d=>d.response.body.result.deployments[0].versions[0].percentage=90,"TARGET_TRAFFIC_NOT_PROVEN"],
 ["concurrent preceding deployment",d=>d.response.body.result.deployments[1].id=id(3),"CONCURRENT_OR_UNEXPECTED_DEPLOYMENT"],
 ["duplicate IDs",d=>d.response.body.result.deployments[1].id=id(2),"DEPLOYMENT_HISTORY_UNCERTAIN"],
 ["incomplete history",d=>d.response.body.result.deployments.pop(),"DEPLOYMENT_HISTORY_UNCERTAIN"],
 ["wrong acknowledged ID",d=>d.journal.acknowledgedDeploymentId=id(4),"DEPLOYMENT_ID_MISMATCH"],
 ["rate limit",d=>d.response.httpStatus=429,"API_RESPONSE_UNCERTAIN"]]){
 test("deployment: "+name,()=>{const d=deployment("promote");mutate(d);blocked(verifyDeployment(P.worker,"promote",d.journal,d.response),reason);});
}
for(const status of [200,403,404,405,409,422,429,500,503,undefined])test("no blind retry for "+status,()=>{const v=classifyWriteAttempt({transportStatus:status});assert.equal(v.status,"RECONCILIATION_REQUIRED");assert.equal(v.retryAllowed,false);});
for(const target of [{repository:"guigrigoli-design/lcm-eceme",base:"main",actor:"integration-app",pr:149},{repository:P.repository,base:P.base,actor:"integration-app",pr:149},{repository:P.repository,base:P.base,actor:"human",pr:149}])
 test("no merge permitted in observer: "+target.repository+" "+target.actor,()=>{const v=authorizeMergeAttempt(target);assert.equal(v.status,"DENIED");assert.equal(v.mutationAllowed,false);});
