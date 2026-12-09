"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createHumanDecisionService,createDecisionRecorder}=require("../tools/content-review/human-decisions.cjs");
const digest="a".repeat(64),actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const report={kind:"reconciliation-report",digest,state:"reconciliation_required_pr",seq:8,status:"MATCHING_DRAFT_PR",baseDrift:false,commitSha:"b".repeat(40),treeSha:"c".repeat(40),prNumber:42,requiresHumanReview:true,mayRetry:false};
function fixture({auth=async()=>actor,read=async()=>report,record}={}){
 const calls=[],svc=createHumanDecisionService({verifySession:auth,reconcile:read,recordDecision:record|| (async x=>{calls.push(x);return true;})});
 const input={bearer:"synthetic",digest,decisionId:"33333333-3333-4333-8333-333333333333",decision:"refer_for_review",reasonCode:"verified_draft"};
 return {svc,calls,input,preview:()=>svc.preview(input),run:async overrides=>svc.decide({...input,approvedEvidenceHash:(await svc.preview(input)).evidenceHash,...overrides})};
}
test("fresh evidence records authenticated actor and canonical evidence, no remote action",async()=>{
 const f=fixture(),out=await f.run({actorId:"ignored"});assert.equal(out.kind,"human-decision-recorded");assert.equal(out.mayRetry,false);assert.equal(out.requiresSeparateReview,true);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].actorId,actor.userId);assert.equal(f.calls[0].sessionId,actor.sessionId);assert.equal(f.calls[0].prNumber,42);assert.equal(f.calls[0].baseDrift,false);assert.ok(!JSON.stringify(out).includes("synthetic"));
});
test("rejects stale evidence, changed session, active journal, and unauthorized role",async()=>{
 const f=fixture();await assert.rejects(f.run({approvedEvidenceHash:"0".repeat(64)}),{message:"STALE_EVIDENCE"});assert.equal(f.calls.length,0);
 await assert.rejects(fixture({auth:async()=>({...actor,aal:"aal1"})}).preview(),{message:"FORBIDDEN"});
 let n=0;await assert.rejects(fixture({auth:async()=>++n===1?actor:{...actor,sessionId:"44444444-4444-4444-8444-444444444444"}}).preview(),{message:"FORBIDDEN"});
 await assert.rejects(fixture({read:async()=>({...report,state:"before_pr"})}).preview(),{message:"UNCONFIRMED_EVIDENCE"});
 await assert.rejects(fixture({read:async()=>({...report,status:"UNCONFIRMED"})}).preview(),{message:"UNCONFIRMED_EVIDENCE"});
});
test("base drift prevents referral; hold and escalation never permit retry",async()=>{
 const f=fixture({read:async()=>({...report,baseDrift:true})});await assert.rejects(f.run(),{message:"INVALID_DECISION"});assert.equal(f.calls.length,0);
 assert.equal((await f.run({decision:"hold",reasonCode:"base_drift"})).mayRetry,false);
 await assert.rejects(f.run({decision:"retry"}),{message:"INVALID_REQUEST"});
});
test("unconfirmed recording cannot produce success or trigger retry",async()=>{
 for(const record of [async()=>false,async()=>{throw Error("upstream confidential")}])await assert.rejects(fixture({record}).run(),{message:"DECISION_UNCONFIRMED"});
});
test("recorder uses thirteen bound parameters and strict result",async()=>{
 const calls=[],r=createDecisionRecorder({query:async(sql,args)=>{calls.push({sql,args});return {rows:[{ok:true}]}}});
 const f=fixture({record:r});await f.run();assert.equal(calls[0].args.length,13);assert.ok(calls[0].sql.includes("$13"));assert.equal(calls[0].args[3],actor.userId);
 await assert.rejects(createDecisionRecorder({query:async()=>({rows:[]})})({}));
});

test("sandbox fixture satisfies content schemas without institutional records",()=>{
 const {validate}=require("../js/content-safety.js"),f=require("./fixtures/content-sandbox.json");
 assert.equal(validate("news",f.news),true);assert.equal(validate("events",f.events),true);
 assert.equal(f.news.length,1);assert.equal(f.events.length,1);assert.ok(f.assets.includes(f.news[0].image));assert.ok(f.events[0].material_link.startsWith("https://example.invalid/"));
});
