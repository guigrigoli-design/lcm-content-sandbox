"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verifyPinned}=require("../tools/content-review/dev-integration/tool-lock-verify.cjs");
const p=require("../docs/03g8k1-audit-consolidation.json");
test("03G.8K.1 exact captured tool lock and CycloneDX digest are preserved",()=>assert.deepEqual(verifyPinned({mode:"local-test",configuredMarker:p.stage}),{stage:p.stage,packages:163,lockSha256:p.tools.lockSha256,sbomSha256:p.tools.sbomSha256,adoptionPending:true,deployment:"blocked"}));
test("03G.8K.1 pinned tools never authorize hosted execution",()=>assert.throws(()=>verifyPinned({mode:"production",configuredMarker:p.stage}),/PINNED_TOOL_LOCK_BLOCKED/));
