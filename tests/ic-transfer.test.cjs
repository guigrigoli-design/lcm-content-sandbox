"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {prepareTransfer,createTransferGate,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const f=require("../tools/admin-center/fixtures.js"),{createCenter}=require("../tools/admin-center/model.cjs");
const copy=x=>JSON.parse(JSON.stringify(x)),base="a".repeat(40);
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
function input(fixture=f){return {index:0,domain_id:2,studentDigest:studentFingerprint(fixture.data.ic.students[0]),role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[0]};}
function make(p={}){return prepareTransfer({...copy(f),...input(),...p});}
test("joint transfer preserves original data and full student history",()=>{
 const fixture=copy(f),before=copy(fixture),r=prepareTransfer({...fixture,...input(fixture)});
 assert.deepEqual(fixture,before);assert.equal(r.atomicFilesRequired,true);assert.equal(r.writeEnabled,false);
 assert.deepEqual(r.history.student,fixture.data.ic.students[0]);
 assert.deepEqual(r.proposedFiles["data_ic.json"].students,fixture.data.ic.students.slice(1));
 assert.deepEqual(r.proposedFiles["data_ic.json"].coords,fixture.data.ic.coords);
 assert.deepEqual(r.proposedFiles["data_ic.json"].docs,fixture.data.ic.docs);
 assert.deepEqual(r.proposedFiles["data_researchers.json"].slice(0,-1),fixture.data.researchers);
 assert.equal(r.proposedFiles["data_researchers.json"].at(-1).domain_id,2);
 assert.equal(r.proposedFiles["data_researchers.json"].at(-1).name,r.history.student.name);
 assert.equal(r.proposedFiles["data_researchers.json"].at(-1).lattes,r.history.student.lattes);
 createCenter({data:{...fixture.data,ic:r.proposedFiles["data_ic.json"],researchers:r.proposedFiles["data_researchers.json"]},assets:fixture.assets});
});
test("explicit domain, valid index, unchanged student and approved photo mandatory",()=>{
 for(const patch of [{domain_id:null},{domain_id:4},{domain_id:"2"},{index:-1},{studentDigest:"b".repeat(64)},{photo:"unknown.png"},{role:{pt:"x"}}])assert.throws(()=>make(patch));
});
test("duplicate Lattes identity blocks transfer including http and https variants",()=>{
 const x=copy(f);x.data.researchers[0].lattes=x.data.ic.students[0].lattes.replace("https:","http:");
 assert.throws(()=>prepareTransfer({...x,...input(x)}),/DUPLICATE_IDENTITY/);
});
test("normalized name collision is flagged even with distinct Lattes",()=>{
 const x=copy(f);x.data.researchers[0].name=" ALUNO   SINTETICO ALFA ";
 assert.throws(()=>prepareTransfer({...x,...input(x)}),/DUPLICATE_IDENTITY/);
});
test("unclassified students remain unaffected and cannot be admitted twice",()=>{
 const r=make(),x=copy(f);x.data.ic=r.proposedFiles["data_ic.json"];x.data.researchers=r.proposedFiles["data_researchers.json"];
 assert.ok(x.data.ic.students.every(s=>!Object.hasOwn(s,"domain_id")));
 assert.throws(()=>prepareTransfer({...x,...input()}),/STUDENT_CHANGED/);
});
const raw=JSON.stringify({baseSha:base,...input()});
const gate=(overrides={})=>createTransferGate({verifySession:async()=>actor,readSnapshot:async()=>({sha:base,...copy(f)}),readHead:async()=>base,...overrides});
test("authorized joint review binds actor base and both candidate files",async()=>{
 const g=gate(),a=await g.prepare({bearer:"synthetic",raw}),b=await g.prepare({bearer:"synthetic",raw});
 assert.equal(a.digest,b.digest);assert.equal(a.actorId,actor.userId);assert.equal(Object.keys(a.proposedFiles).length,2);assert.equal(Object.hasOwn(a,"content"),false);
 assert.notEqual(a.digest,(await g.prepare({bearer:"synthetic",raw:JSON.stringify({baseSha:base,...input(),domain_id:3})})).digest);
});
test("authorization, stale base, injected fields rejected",async()=>{
 await assert.rejects(gate({verifySession:async()=>({...actor,aal:"aal1"})}).prepare({bearer:"synthetic",raw}),/FORBIDDEN/);
 await assert.rejects(gate({readHead:async()=>"b".repeat(40)}).prepare({bearer:"synthetic",raw}),/STALE_BASE/);
 await assert.rejects(gate().prepare({bearer:"synthetic",raw:JSON.stringify({...JSON.parse(raw),name:"altered"})}),/INVALID_ENVELOPE/);
 let n=0;await assert.rejects(gate({verifySession:async()=>++n===1?actor:{...actor,active:false}}).prepare({bearer:"synthetic",raw}),/FORBIDDEN/);
});
