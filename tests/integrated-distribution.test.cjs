"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verifySnapshot,verifyProjection}=require("../tools/content-review/dev-integration/integrated-distribution.cjs");
const m=require("../docs/03g8i-integrated-distribution.json"),pins=require("../docs/03g8b-public-asset-pins.json");
const opts={mode:"local-test",configuredMarker:m.stage};
test("03G.8I snapshot binds 36 files and actual public and private evidence without hosted approval",()=>{
 assert.deepEqual(verifySnapshot(opts),{stage:m.stage,delta:36,publicAssets:79,privateAssets:3,hostedPrerequisitesSatisfied:0,decision:"NO_GO"});
});
test("03G.8I refuses fabricated review, hosted authorization, digest drift and deployment",()=>{
 for(const patch of [{independentReview:"approved"},{authorization:"yes"},{deployment:"allowed"},{public:{...m.public,evidence:{...m.public.evidence,candidateSha256:"0".repeat(64)}}},{integratedRelease:"release"}])assert.throws(()=>verifySnapshot({...opts,snapshot:{...m,...patch}}),/INTEGRATED_DISTRIBUTION_BLOCKED/);
 assert.throws(()=>verifySnapshot({...opts,mode:"production"}),/scope/);
});
test("03G.8I projection rejects unauthorized paths and digest drift",()=>{
 const p={paths:Object.keys(pins.blobs),readAsset:()=>Buffer.from("fixture")};
 assert.throws(()=>verifyProjection({...p,paths:[...p.paths,"review.css"]}),/public-paths/);
 assert.throws(()=>verifyProjection(p),/public-distribution-drift/);
});
