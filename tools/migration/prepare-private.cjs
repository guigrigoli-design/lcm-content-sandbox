"use strict";
// Single private preparation command. Does not fetch, install, apply, commit, push or deploy.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const manifest=require("./transfer-manifest.json");
const root=path.resolve(__dirname,"../..");
const env={...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"};
const hash=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function verifyWorkingModules(read){
 // Source groups are fixed to the preceding approved RC; excluded files need not be executed.
 for(const group of ["browser","server","sql","migration"])for(const e of manifest.groups[group])assert.equal(hash(read(e.path)),e.blob,"WORKTREE_BYTES_CHANGED:"+e.path);
}
function execute({run,read,sourceRoot,targetRoot}){
 verifyWorkingModules(read);
 const inventory=run("verify-transfer.cjs",[sourceRoot,targetRoot]);
 assert.equal(inventory.kind,"lcm-institutional-transfer-review-v1");assert.equal(inventory.source,manifest.source.revision);assert.equal(inventory.target,manifest.target.revision);assert.equal(inventory.deployEnabled,false);
 const migration=run("prepare-migration-package.cjs",[targetRoot]);
 assert.equal(migration.kind,"lcm-publication-migration-private-package-v1");assert.equal(migration.baseSha,manifest.target.revision);assert.equal(migration.recordCount,65);assert.equal(migration.verifiedPngBlobs,56);assert.equal(migration.metadataPreserved,true);assert.deepEqual(migration.domainCounts,{1:24,2:19,3:22});assert.equal(migration.deployEnabled,false);assert.equal(migration.files.length,3);
 const overlay=run("prepare-admin-overlay.cjs",[sourceRoot,targetRoot]);
 assert.equal(overlay.kind,"lcm-local-admin-overlay-v1");assert.equal(overlay.targetRevision,manifest.target.revision);assert.equal(overlay.outputFiles,20);assert.equal(overlay.completeDistribution,false);assert.equal(overlay.deployEnabled,false);
 return {kind:"lcm-private-preparation-report-v1",status:"PREPARATION_COMPLETE_NOT_DEPLOYABLE",inventoryRevision:inventory.source,targetRevision:inventory.target,publications:migration.recordCount,domains:migration.domainCounts,pngVerified:migration.verifiedPngBlobs,migrationFiles:migration.files.length,overlayFiles:overlay.outputFiles,privateDirectories:{migration:migration.outputDirectory,overlay:overlay.outputDirectory},requiresHumanReview:true,writeEnabled:false,deployEnabled:false};
}
function assertCleanWorktree(git,root){
 assert.equal(git(root,["status","--porcelain","--untracked-files=no"]),"","SANDBOX_TRACKED_CHANGES");
}
function main(target){
 assert.equal(Number(process.versions.node.split(".")[0]),22,"NODE_22_REQUIRED");
 const targetRoot=path.resolve(target);
 assert.notEqual(targetRoot,root,"DISTINCT_CLONES_REQUIRED");
 const git=(cwd,args)=>execFileSync("git",args,{cwd,encoding:"utf8",env,stdio:["ignore","pipe","pipe"]}).trim();
 assert.equal(git(root,["rev-parse","--show-toplevel"]).replaceAll("\\","/").toLowerCase(),root.replaceAll("\\","/").toLowerCase(),"SANDBOX_ROOT_REQUIRED");
 assert.equal(git(targetRoot,["rev-parse","--show-toplevel"]).replaceAll("\\","/").toLowerCase(),targetRoot.replaceAll("\\","/").toLowerCase(),"INSTITUTIONAL_ROOT_REQUIRED");
 assert.equal(git(targetRoot,["rev-parse","--verify","refs/heads/main"]),manifest.target.revision,"LOCAL_MAIN_CHANGED");
 // Ensure the currently checked out tracked source is unmodified, including the orchestration scripts.
 assertCleanWorktree(git,root);
 let step="inventory";
 const run=(name,args)=>{step=name;const stdout=execFileSync(process.execPath,[path.join(__dirname,name),...args],{cwd:root,env,encoding:"utf8",maxBuffer:4*1024*1024,stdio:["ignore","pipe","pipe"]});return JSON.parse(stdout);};
 try{return execute({run,read:p=>fs.readFileSync(path.join(root,p)),sourceRoot:root,targetRoot});}
 catch(e){console.error("PREPARATION_STOPPED_AT:"+step);throw e;}
}
module.exports={execute,verifyWorkingModules,assertCleanWorktree};
if(require.main===module){
 try{assert.equal(process.argv.length,3,"USAGE");console.log(JSON.stringify(main(process.argv[2]),null,2));}
 catch(e){console.error("PRIVATE_PREPARATION_UNCONFIRMED:",e.code??e.name);if(typeof e.message==="string"&&/^[A-Z][A-Z0-9_]*(?::[a-zA-Z0-9_./-]+)?$/.test(e.message))console.error("REQUIREMENT:",e.message);process.exitCode=1;}
}
