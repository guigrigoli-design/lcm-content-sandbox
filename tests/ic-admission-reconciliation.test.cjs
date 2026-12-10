"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createReconciliation,createReadOnlyInspector}=require("../tools/content-review/ic-admission-reconciliation.cjs");
const {createJournalReader}=require("../tools/content-review/ic-admission-journal-reader.cjs");
const {createHumanDecisionService}=require("../tools/content-review/ic-admission-human-decisions.cjs");
const base="a".repeat(40),commit="b".repeat(40),tree="c".repeat(40),digest="d".repeat(64),repo="guigrigoli-design/lcm-content-sandbox",branch="ic-admission/"+digest;
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const contents={"data_ic.json":"{\"students\":[]}\n","data_researchers.json":"[{\"domain_id\":2}]\n"};
const files=Object.keys(contents).map(filename=>({filename,status:"modified",sha:createHash("sha1").update("blob "+Buffer.byteLength(contents[filename])+"\0").update(contents[filename]).digest("hex")}));
const fileDigests=Object.fromEntries(Object.entries(contents).map(([k,v])=>[k,createHash("sha256").update(v).digest("hex")]));
const j={digest,fileDigests,baseSha:base,branch,seq:8,state:"reconciliation_required_pr",treeSha:tree,commitSha:commit,ref:"refs/heads/"+branch,prNumber:null};
const p={number:1,state:"open",draft:true,head:{ref:branch,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:base,repo:{full_name:repo}}};
const github={ref:async()=>commit,head:async()=>base,commit:async()=>({sha:commit,tree:{sha:tree},parents:[{sha:base}],message:"LCM IC admission "+digest}),compare:async()=>({status:"ahead",ahead_by:1,behind_by:0,total_commits:1,commits:[{sha:commit}],files}),file:async path=>({content:contents[path],sha:files.find(f=>f.filename===path).sha}),pulls:async()=>[p]};
const setup=(patch={},deps={})=>createReconciliation({verifySession:async()=>actor,readJournal:async()=>j,github:{...github,...patch},...deps});
const args={bearer:"synthetic",digest};
test("joint reconciliation verifies both committed files and draft",async()=>{const r=await setup()(args);assert.equal(r.status,"MATCHING_DRAFT_PR");assert.equal(r.mayRetry,false);assert.equal(r.prNumber,1);assert.equal(Object.hasOwn(r,"fileDigests"),false);});
test("partial, extra, duplicated or corrupted content cannot verify",async()=>{
 for(const changed of [[files[0]],[...files,{filename:"data_intro.json",status:"modified",sha:"e".repeat(40)}],[files[0],files[0]]])assert.equal((await setup({compare:async()=>({...await github.compare(),files:changed})})(args)).status,"UNCONFIRMED");
 assert.equal((await setup({file:async path=>({...await github.file(path),content:"tampered"})})(args)).status,"UNCONFIRMED");
});
test("absence and observation drift never allow retry",async()=>{
 const a=await setup({ref:async()=>null,pulls:async()=>[]},{readJournal:async()=>({...j,ref:null})})(args);assert.equal(a.status,"NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT");assert.equal(a.mayRetry,false);
 let n=0;assert.equal((await setup({ref:async()=>++n===1?commit:null})(args)).status,"OBSERVATION_CHANGED");
});
test("human referral requires fresh verified evidence and is not an admission",async()=>{
 const records=[],h=createHumanDecisionService({verifySession:async()=>actor,reconcile:setup(),recordDecision:async x=>{records.push(x);return true;}});
 const e=await h.preview(args),d=await h.decide({...args,decisionId:"33333333-3333-4333-8333-333333333333",decision:"refer_for_review",reasonCode:"verified_draft",approvedEvidenceHash:e.evidenceHash});
 assert.equal(d.kind,"ic-admission-human-decision-recorded");assert.equal(d.mayRetry,false);assert.equal(records.length,1);
});
test("reader only accesses hashes and execution evidence",async()=>{
 const read=createJournalReader({query:async(sql,params)=>{assert.match(sql,/lcm_ic_admission_execution/);assert.match(sql,/file_digests/);assert.doesNotMatch(sql,/session_id|actor_id|\.history/);assert.deepEqual(params,[digest]);return {rows:[j]};}});
 assert.deepEqual((await read(digest)).fileDigests,fileDigests);
});
test("observer reads only admission files",async()=>{
 const g=createReadOnlyInspector({token:"synthetic",request:async(url,opt)=>{assert.equal(opt.method,"GET");const path=Object.keys(contents).find(k=>url.includes(k));return new Response(JSON.stringify({path,type:"file",encoding:"base64",sha:files.find(f=>f.filename===path).sha,size:Buffer.byteLength(contents[path]),content:Buffer.from(contents[path]).toString("base64")}));}});
 for(const path of Object.keys(contents))assert.equal((await g.file(path,commit)).content,contents[path]);
 await assert.rejects(g.file("data_intro.json",commit));
});
