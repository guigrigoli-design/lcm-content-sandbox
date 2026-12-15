"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),m=require("../docs/03g8m-review-supplement.json");
const {verifySupplement}=require("../tools/content-review/dev-integration/review-supplement.cjs");
const opts={mode:"local-test",configuredMarker:m.stage};
test("03G.8M independent review supplement binds 73 additions to original candidate",()=>assert.deepEqual(verifySupplement(opts),{stage:m.stage,delta:73,originalCriteria:12,supplementCriteria:10,independentReview:"pending",recoveryObserved:m.evidence.recovery.status,recoveryConclusion:m.evidence.recovery.conclusion,decision:"NO_GO"}));
test("03G.8M refuses forged reviewer conclusion, authorization or evidence drift",()=>{for(const patch of [{reviewerConclusion:"approved"},{authorization:"yes"},{decision:"GO"},{checks:m.checks.map(x=>({...x,review:"approved"}))},{source:{...m.source,delta:{}}}])assert.throws(()=>verifySupplement({...opts,snapshot:{...m,...patch}}),/REVIEW_SUPPLEMENT_BLOCKED/);assert.throws(()=>verifySupplement({...opts,mode:"production"}),/scope/);});
