"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createReconciliation,createReadOnlyInspector}=require("../tools/content-review/expanded-reconciliation.cjs");
const {createHumanDecisionService}=require("../tools/content-review/expanded-human-decisions.cjs");
const {createJournalReader}=require("../tools/content-review/expanded-journal-reader.cjs");
const base="a".repeat(40),commit="b".repeat(40),tree="c".repeat(40),blob="d".repeat(40),repo="guigrigoli-design/lcm-content-sandbox";
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const path="data_intro.json",content=JSON.stringify({pt:"Texto sintético",en:"Synthetic text",es:"Texto sintético"},null,2)+"\n";
const digest=createHash("sha256").update(JSON.stringify({kind:"expanded-review-candidate-v1",path,baseSha:base,content,actorId:actor.userId})).digest("hex"),branch="expanded-review/"+digest;
const j={digest,actorId:actor.userId,baseSha:base,path,branch,seq:8,state:"reconciliation_required_pr",treeSha:tree,commitSha:commit,ref:"refs/heads/"+branch,prNumber:null};
const p={number:1,state:"open",draft:true,head:{ref:branch,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:base,repo:{full_name:repo}}};
const github={ref:async()=>commit,head:async()=>base,commit:async()=>({sha:commit,tree:{sha:tree},parents:[{sha:base}],message:"LCM expanded review "+digest}),compare:async()=>({status:"ahead",ahead_by:1,behind_by:0,total_commits:1,commits:[{sha:commit}],files:[{filename:path,status:"modified",sha:blob}]}),file:async()=>({sha:blob,content}),pulls:async()=>[p]};
const setup=(patch={},deps={})=>createReconciliation({verifySession:async()=>actor,readJournal:async()=>j,github:{...github,...patch},...deps});
const args={bearer:"synthetic",digest};
test("expanded evidence verifies actor-bound digest, commit, single file and draft",async()=>{
 const r=await setup()(args);assert.equal(r.status,"MATCHING_DRAFT_PR");assert.equal(r.prNumber,1);assert.equal(r.mayRetry,false);assert.equal(Object.hasOwn(r,"actorId"),false);
});
test("missing ref never proves absence of remote effect",async()=>{
 const r=await setup({ref:async()=>null,pulls:async()=>[]},{readJournal:async()=>({...j,ref:null})})(args);
 assert.equal(r.status,"NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT");assert.equal(r.mayRetry,false);
});
test("wrong actor digest or extra modified file cannot verify",async()=>{
 const a=await setup({}, {readJournal:async()=>({...j,actorId:"33333333-3333-4333-8333-333333333333"})})(args);assert.equal(a.status,"UNCONFIRMED");
 const b=await setup({compare:async()=>({...await github.compare(),files:[{filename:path,status:"modified",sha:blob},{filename:"package.json",status:"modified",sha:blob}]})})(args);assert.equal(b.status,"UNCONFIRMED");
});
test("base drift and changed observations cannot refer for review",async()=>{
 const drift=await setup({head:async()=>"e".repeat(40)})(args);assert.equal(drift.baseDrift,true);
 let n=0;const changed=await setup({ref:async()=>++n===1?commit:null})(args);assert.equal(changed.status,"OBSERVATION_CHANGED");
 const h=createHumanDecisionService({verifySession:async()=>actor,reconcile:async()=>drift,recordDecision:async()=>{throw Error("unexpected");}});
 const e=await h.preview(args);await assert.rejects(h.decide({...args,decisionId:"33333333-3333-4333-8333-333333333333",decision:"refer_for_review",reasonCode:"verified_draft",approvedEvidenceHash:e.evidenceHash}),/INVALID_DECISION/);
});
test("human decision is non-mutating and requires fresh evidence",async()=>{
 const records=[],h=createHumanDecisionService({verifySession:async()=>actor,reconcile:setup(),recordDecision:async x=>{records.push(x);return true;}});
 const e=await h.preview(args),d=await h.decide({...args,decisionId:"33333333-3333-4333-8333-333333333333",decision:"refer_for_review",reasonCode:"verified_draft",approvedEvidenceHash:e.evidenceHash});
 assert.equal(d.kind,"expanded-human-decision-recorded");assert.equal(d.mayRetry,false);assert.equal(records.length,1);
});
test("reader selects expanded journal and actor ID but not session",async()=>{
 const read=createJournalReader({query:async(sql,params)=>{assert.match(sql,/lcm_expanded_execution/);assert.match(sql,/actor_id/);assert.doesNotMatch(sql,/session_id/);assert.deepEqual(params,[digest]);return {rows:[j]};}});
 assert.equal((await read(digest)).actorId,actor.userId);
});
test("read-only inspector verifies Git blob bytes with GET only",async()=>{
 const calls=[],bytes=Buffer.from(content),sha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 const g=createReadOnlyInspector({token:"synthetic",request:async(url,opt)=>{calls.push({url,method:opt.method});return new Response(JSON.stringify({path,type:"file",encoding:"base64",sha,size:bytes.length,content:bytes.toString("base64")}));}});
 assert.deepEqual(await g.file(path,commit),{sha,content});await assert.rejects(g.file("package.json",commit));assert.equal(calls.length,1);assert.equal(calls[0].method,"GET");
});
