"use strict";
// Offline composition only. No HTTP listener, hosted binding, deployment or disk output.
const {createHash}=require("node:crypto");
const {prepareFromLocalGit}=require("./public-reconciliation.cjs");
const {createPrivatePackage}=require("./private-package.cjs");
const publicPlan=require("../../../docs/03g8a-public-reconciliation.json");
const allowlist=require("../../../tests/fixtures/site-03g8a/public-assets.json");
const privatePlan=require("../../../docs/03g7f5-private-distribution.json");
const marker="03g8c-local-only";
const check=(ok,why)=>{if(!ok)throw Error("SELECTIVE_COMPOSITION_BLOCKED:"+why);};
const changes=["data_publications.json","js/content-safety.js"].sort();
const sha=b=>createHash("sha256").update(b).digest("hex");
function publicProjection(bundle){
 check(bundle?.summary?.deployment==="blocked"&&Array.isArray(bundle.paths)&&typeof bundle.readAsset==="function"&&typeof bundle.readOriginal==="function","public-bundle");
 check(allowlist.length===79&&new Set(allowlist).size===79&&bundle.paths.length===79&&new Set(bundle.paths).size===79&&allowlist.every(p=>bundle.paths.includes(p)),"public-paths");
 const projected=new Map(),changed=[];
 for(const p of allowlist){
  const b=bundle.readAsset(p),old=bundle.readOriginal(p);
  check(Buffer.isBuffer(b)&&b.length>0&&Buffer.isBuffer(old)&&old.length>0,"public-bytes");
  if(!b.equals(old))changed.push(p);
  projected.set(p,Buffer.from(b));
 }
 check(JSON.stringify(changed.sort())===JSON.stringify(changes),"public-diff");
 const hashes=Object.freeze([...projected].map(([path,b])=>Object.freeze({path,sha256:sha(b)})));
 return Object.freeze({paths:Object.freeze([...projected.keys()]),hashes,readAsset(p){const b=projected.get(p);return b?Buffer.from(b):undefined;}});
}
async function privateHandler(options){
 const {createPersistentPrivateBoundary}=await import("./persistent-private-boundary.mjs");
 const assets=createPrivatePackage({mode:"local-test",configuredMarker:privatePlan.stage});
 const {policyRevision,authorityId,queryLinks,queryGrants,access,identity,readHead,createAdapters,now}=options||{};
 // Fixed origin and marker; never accept caller-provided asset loader or hosted target.
 return createPersistentPrivateBoundary({mode:"local-test",configuredOrigin:privatePlan.origin,configuredMarker:privatePlan.stage,
 policyRevision,authorityId,queryLinks,queryGrants,access,identity,readHead,createAdapters,now,loadAsset:assets.loadAsset});
}
async function createSelectiveComposition({mode,configuredMarker,sourceDirectory,privateOptions}={}){
 check(mode==="local-test"&&configuredMarker===marker,"scope");
 const bundle=prepareFromLocalGit({mode,configuredMarker:publicPlan.stage,sourceDirectory});
 const publicAssets=publicProjection(bundle);
 const handlePrivate=await privateHandler(privateOptions);
 // Separate capabilities: no common route dispatcher, private files never enter publicAssets.
 return Object.freeze({publicAssets,handlePrivate,summary:Object.freeze({stage:marker,mode,publicAssets:79,privateAssets:3,
 privateOrigin:privatePlan.origin,sourceCommit:publicPlan.source.commit,deployment:"blocked",invitesEnabled:false,mutationsEnabled:false,requiresIndependentReview:true})});
}
module.exports={createSelectiveComposition,publicProjection,privateHandler};
