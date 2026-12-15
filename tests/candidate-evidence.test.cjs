"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verifyCandidate}=require("../tools/content-review/dev-integration/candidate-evidence.cjs");
const plan=require("../docs/03g8g-candidate-evidence.json");
const opts={mode:"local-test",configuredMarker:"03g8g-documentary-only"};
test("03G.8G documentary snapshot binds all 27 delta files, six PRs and unresolved hosted gates",()=>{
 assert.deepEqual(verifyCandidate(opts),{stage:"03g8g-documentary-only",delta:27,chain:6,core:659,integratedPrivate:123,hostedPrerequisitesSatisfied:0,hostedChecksRun:0,publicAssembly:"pending",independentReview:"pending",decision:"NO_GO",snapshotOnly:true});
});
test("03G.8G rejects evidence drift and unsupported promotion of readiness",()=>{
 for(const patch of [{decision:"GO"},{authorization:"yes"},{independentReview:"approved"},{public:{...plan.public,realAssembly:"approved"}},{prerequisites:plan.prerequisites.map(x=>({...x,hostedSatisfied:true}))},{privateWorkerd:{...plan.privateWorkerd,hostedVerified:true}},{chain:plan.chain.slice(1)},{source:{...plan.source,delta:{}}}])
 assert.throws(()=>verifyCandidate({...opts,candidate:{...plan,...patch}}),/CANDIDATE_EVIDENCE_BLOCKED/);
});
test("03G.8G rejects hosted execution and incorrect marker",()=>{
 for(const patch of [{mode:"production"},{configuredMarker:"wrong"}])assert.throws(()=>verifyCandidate({...opts,...patch}),/scope/);
});
