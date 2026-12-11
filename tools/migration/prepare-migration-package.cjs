"use strict";
// Private migration package. No changes to clones, Git refs, distributions or remote services.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const approved=require("./approved-publications.json"),{candidate}=require("./prepare-approved.cjs");
const {run:verifyLocal,verifyPublications,gitBlob}=require("./verify-local.cjs");
const {validate}=require("../../js/content-safety.js");
const targets=Object.freeze({
 "data_publications.json":approved.sourceBlob,
 "js/content-safety.js":"6ec05dcfd6bd06e579b8b2e2fa9133f1d6e496aa",
 "js/modules/view_publications.js":"47feeafaad0ca682bd4c94569a8f2d8060e6e7b0"
});
const source=Object.freeze({
 "js/content-safety.js":"84f1d1a275ba86bc79a9a6464b2c7511b32ae274",
 "tools/migration/public-renderers/view_publications.js":"9948f72a82d36764f2d5f2e3f669d556b0151793"
});
function checked(bytes,sha){assert(Buffer.isBuffer(bytes)&&gitBlob(bytes)===sha,"BLOB_MISMATCH");return bytes;}
function assemble({raw,migrated,safety,renderer}){
 checked(safety,source["js/content-safety.js"]);checked(renderer,source["tools/migration/public-renderers/view_publications.js"]);
 assert.equal(verifyPublications(raw,migrated),65);
 assert.equal(migrated.recordCount,65);assert.deepEqual(migrated.domainCounts,{1:24,2:19,3:22});
 assert(validate("publications",migrated.proposedRows),"TARGET_SCHEMA_INVALID");
 return new Map([["data_publications.json",Buffer.from(JSON.stringify(migrated.proposedRows,null,2)+"\n")],["js/content-safety.js",safety],["js/modules/view_publications.js",renderer]]);
}
function run(root){
 const cwd=path.resolve(root),git=args=>execFileSync("git",args,{cwd,encoding:"buffer",maxBuffer:64*1024*1024,stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"}});
 const head=()=>git(["rev-parse","--verify","refs/heads/main"]).toString("ascii").trim();
 assert.equal(head(),approved.sourceCommit,"LOCAL_MAIN_CHANGED");
 const preflight=verifyLocal(cwd);
 assert.equal(preflight.metadataPreservedRecords,65);assert.equal(preflight.verifiedPngBlobs,56);
 const before=new Map(Object.entries(targets).map(([p,sha])=>[p,checked(git(["cat-file","blob",approved.sourceCommit+":"+p]),sha)]));
 const raw=before.get("data_publications.json"),migrated=candidate(raw);
 const files=assemble({raw,migrated,safety:fs.readFileSync(path.join(__dirname,"../../js/content-safety.js")),renderer:fs.readFileSync(path.join(__dirname,"public-renderers/view_publications.js"))});
 assert.equal(head(),approved.sourceCommit,"LOCAL_MAIN_CHANGED");
 const hash=b=>createHash("sha256").update(b).digest("hex");
 const report={kind:"lcm-publication-migration-private-package-v1",repository:approved.sourceRepository,baseSha:approved.sourceCommit,recordCount:65,domainCounts:migrated.domainCounts,verifiedPngBlobs:56,metadataPreserved:true,requiresAtomicChange:true,requiresHumanReview:true,writeEnabled:false,deployEnabled:false,files:[...files].map(([p,b])=>({path:p,beforeBlob:gitBlob(before.get(p)),afterBlob:gitBlob(b),beforeSha256:hash(before.get(p)),afterSha256:hash(b)}))};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-publication-migration-"));
 try{
  for(const [group,map] of [["candidate",files],["rollback",before]])for(const [p,b] of map){const dest=path.join(dir,group,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b,{flag:"wx",mode:0o600});}
  fs.writeFileSync(path.join(dir,"migration-report.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
 return {...report,outputDirectory:dir};
}
module.exports={assemble,run};
if(require.main===module){try{assert.equal(process.argv.length,3,"USAGE");console.log(JSON.stringify(run(process.argv[2]),null,2));}catch(e){console.error("MIGRATION_PACKAGE_UNCONFIRMED:",e.code??e.name);process.exitCode=1;}}
