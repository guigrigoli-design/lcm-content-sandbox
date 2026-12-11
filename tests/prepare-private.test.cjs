"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execute}=require("../tools/migration/prepare-private.cjs"),m=require("../tools/migration/transfer-manifest.json");
const root=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p));
const reports=[
 {kind:"lcm-institutional-transfer-review-v1",source:m.source.revision,target:m.target.revision,deployEnabled:false},
 {kind:"lcm-publication-migration-private-package-v1",baseSha:m.target.revision,recordCount:65,verifiedPngBlobs:56,metadataPreserved:true,domainCounts:{1:24,2:19,3:22},deployEnabled:false,files:[{},{},{}],outputDirectory:"synthetic/migration"},
 {kind:"lcm-local-admin-overlay-v1",targetRevision:m.target.revision,outputFiles:19,completeDistribution:false,deployEnabled:false,outputDirectory:"synthetic/overlay"}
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
