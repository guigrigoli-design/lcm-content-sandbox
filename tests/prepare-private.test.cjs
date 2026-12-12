"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execute}=require("../tools/migration/prepare-private.cjs"),m=require("../tools/migration/transfer-manifest.json");
const root=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p));
const reports=[
 {kind:"lcm-institutional-transfer-review-v1",source:m.source.revision,target:m.target.revision,deployEnabled:false},
 {kind:"lcm-publication-migration-private-package-v1",baseSha:m.target.revision,recordCount:65,verifiedPngBlobs:56,metadataPreserved:true,domainCounts:{1:24,2:19,3:22},deployEnabled:false,files:[{},{},{}],outputDirectory:"synthetic/migration"},
 {kind:"lcm-local-admin-overlay-v1",targetRevision:m.target.revision,outputFiles:20,completeDistribution:false,deployEnabled:false,outputDirectory:"synthetic/overlay"}
];
test("private sequence uses real pinned source files and reports only preparation",()=>{
 const calls=[],r=execute({read,sourceRoot:"sandbox",targetRoot:"institutional",run:(n,a)=>{calls.push([n,a]);return structuredClone(reports[calls.length-1]);}});
 assert.deepEqual(calls,[["verify-transfer.cjs",["sandbox","institutional"]],["prepare-migration-package.cjs",["institutional"]],["prepare-admin-overlay.cjs",["sandbox","institutional"]]]);
 assert.equal(r.status,"PREPARATION_COMPLETE_NOT_DEPLOYABLE");assert.equal(r.deployEnabled,false);
});
test("source drift blocks all work and failed migration prevents overlay",()=>{
 let calls=0;assert.throws(()=>execute({read:p=>p==="js/content-safety.js"?Buffer.from("drift"):read(p),run:()=>{calls++;},sourceRoot:"s",targetRoot:"t"}),/WORKTREE_BYTES_CHANGED/);assert.equal(calls,0);
 assert.throws(()=>execute({read,sourceRoot:"s",targetRoot:"t",run:()=>{calls++;if(calls===1)return reports[0];return {...reports[1],recordCount:64};}}));assert.equal(calls,2);
});

// Exercise the actual CLI cleanliness check with real Git, not mock reports.
test("clean tracked worktree passes and tracked modifications fail",()=>{
 const os=require("node:os"),{execFileSync}=require("node:child_process"),{assertCleanWorktree}=require("../tools/migration/prepare-private.cjs");
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-clean-test-"));
 const git=(cwd,args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 try{
  git(dir,["init"]);fs.writeFileSync(path.join(dir,"tracked.txt"),"synthetic\n");git(dir,["add","tracked.txt"]);git(dir,["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","-c","commit.gpgsign=false","commit","-m","synthetic"]);
  assert.doesNotThrow(()=>assertCleanWorktree(git,dir));
  fs.writeFileSync(path.join(dir,"untracked.txt"),"synthetic");assert.doesNotThrow(()=>assertCleanWorktree(git,dir));
  fs.writeFileSync(path.join(dir,"tracked.txt"),"modified\n");assert.throws(()=>assertCleanWorktree(git,dir),/SANDBOX_TRACKED_CHANGES/);
  git(dir,["add","tracked.txt"]);assert.throws(()=>assertCleanWorktree(git,dir),/SANDBOX_TRACKED_CHANGES/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
