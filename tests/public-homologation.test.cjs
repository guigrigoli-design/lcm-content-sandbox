"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {scope,digestDistribution,validateResult}=require("../tools/content-review/dev-integration/public-homologation.cjs");
const pins=require("../docs/03g8b-public-asset-pins.json");
const good={assets:79,buckets:10,renderComparisons:45,browserComparisons:42,languages:3,changed:["data_publications.json","js/content-safety.js"],counts:{publications:65,researchers:43,students:2,loggedIn:false},legacyLoginDisabled:true,deployment:"blocked",mode:"native-node-vm",browser:"chromium-offline-functional",externalResources:"blocked-except-local-pinned-alpine",visualLayoutVerified:false};
test("03G.8H acceptance requires exact counts and both native and browser comparisons",()=>{
 assert.doesNotThrow(()=>validateResult(good));
 for(const patch of [{assets:78},{renderComparisons:44},{browserComparisons:41},{counts:{...good.counts,researchers:42}},{legacyLoginDisabled:false},{visualLayoutVerified:true},{deployment:"allowed"}])assert.throws(()=>validateResult({...good,...patch}),/PUBLIC_HOMOLOGATION_BLOCKED/);
});
test("03G.8H rejects foreign paths and unpinned source bytes",()=>{
 const bundle={summary:{deployment:"blocked"},paths:Object.keys(pins.blobs),readOriginal:()=>Buffer.from("wrong"),readAsset:()=>Buffer.from("wrong")};
 assert.throws(()=>digestDistribution({...bundle,paths:[...bundle.paths,"docs/private.md"]}),/paths/);
 assert.throws(()=>digestDistribution(bundle),/source-pin/);
});
test("03G.8H rejects nonlocal scope",()=>{
 assert.doesNotThrow(()=>scope({mode:"local-test",configuredMarker:"03g8h-public-local-only"}));
 for(const o of [{mode:"production",configuredMarker:"03g8h-public-local-only"},{mode:"local-test",configuredMarker:"wrong"}])assert.throws(()=>scope(o),/scope/);
});
