"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createAdmissionDraftService}=require("../tools/content-review/admission-draft-service.cjs"),{createAdmissionDraftHandler}=require("../tools/content-review/admission-draft-http-local.cjs"),{studentFingerprint}=require("../tools/content-review/ic-transfer.cjs"),fixture=require("../tools/admin-center/fixtures.js"),plan=require("../tools/content-review/institutional-read-plan.json");
const user="11111111-1111-4111-8111-111111111111",id="33333333-3333-4333-8333-333333333333",base="c".repeat(40),bearer="synthetic.admission.token";
function setup(){
 let head=base,actor={userId:user,sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true},data=structuredClone(fixture),saved=null,calls=[];
 const query=async(sql,p)=>{calls.push({sql,p});let result;
  if(sql.includes(".save(")){if(saved&&(p[3]!==saved.version||p[4]!==saved.baseSha||p[5]!==saved.studentDigest))result={status:"conflict"};else{saved={id:p[2],version:p[3]+1,baseSha:p[4],studentDigest:p[5],contentDigest:p[7],savedAt:"2026-01-01T00:00:00Z",content:p[6]};const {content,...m}=saved;result={status:"saved",...m};}}
  else if(sql.includes(".load("))result=saved?{status:"found",...saved}:{status:"not_found"};
  else{const {content,...m}=saved||{};result={status:"listed",drafts:saved?[m]:[]};}return {rows:[{result}]};};
 const service=createAdmissionDraftService({mode:"local-test",verifySession:async t=>t===bearer?actor:null,readHead:async()=>head,readSnapshot:async sha=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(data)}),query});
 const input={index:0,studentDigest:studentFingerprint(data.data.ic.students[0]),domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:data.assets.members[0]};
 return {service,calls,data,changeHead:()=>{head="d".repeat(40);},changeSession:()=>{actor.sessionId="44444444-4444-4444-8444-444444444444";},revoke:()=>{actor.active=false;},tamper:()=>{const c=JSON.parse(saved.content);c.evidence.fileDigests["data_ic.json"]="0".repeat(64);saved.content=JSON.stringify(c);saved.contentDigest=createHash("sha256").update(saved.content).digest("hex");},request:{bearer,id,expectedVersion:0,baseSha:base,input}};
}
test("admission draft revalidates both files and history across a new session",async()=>{
 const x=setup(),s=x.service,before=structuredClone(x.data),r=await s.save(x.request);assert.equal(r.status,"saved");assert.equal(r.version,1);assert.equal(r.admissionEffective,false);assert(!Object.hasOwn(r,"proposal"));
 const saved=JSON.parse(x.calls[0].p[6]);assert.deepEqual(Object.keys(saved.evidence.fileDigests).sort(),["data_ic.json","data_researchers.json"]);assert(!x.calls[0].p.includes(bearer));
 assert.equal((await s.save(x.request)).status,"conflict");const l=await s.list({bearer});assert.equal(l.drafts.length,1);assert(!Object.hasOwn(l.drafts[0],"input"));assert(!Object.hasOwn(l.drafts[0],"content"));
 x.changeSession();const f=await s.load({bearer,id});assert.equal(f.status,"found");assert.deepEqual(f.input,x.request.input);assert.equal(f.proposal.proposedFiles["data_ic.json"].students.length,before.data.ic.students.length-1);assert.equal(f.proposal.proposedFiles["data_researchers.json"].length,before.data.researchers.length+1);assert.deepEqual(f.proposal.history.student,before.data.ic.students[0]);assert.equal(f.proposal.history.admittedResearcher.domain_id,2);assert.deepEqual(x.data,before);
 assert.equal((await s.save({...x.request,expectedVersion:1,input:{...x.request.input,domain_id:3}})).version,2);assert.equal((await s.load({bearer,id})).proposal.history.admittedResearcher.domain_id,3);
});
test("reject stale, invalid student, corrupt evidence and revoked session",async()=>{
 const x=setup(),s=x.service;await assert.rejects(s.save({...x.request,input:{...x.request.input,domain_id:4}}),/INVALID_DRAFT/);await assert.rejects(s.save({...x.request,input:{...x.request.input,studentDigest:"0".repeat(64)}}),/STUDENT_CHANGED/);assert.equal(x.calls.length,0);
 await s.save(x.request);x.tamper();await assert.rejects(s.load({bearer,id}),/DRAFT_STORE_UNCONFIRMED/);x.changeHead();const r=await s.load({bearer,id});assert.equal(r.status,"stale");assert(!Object.hasOwn(r,"proposal"));assert.equal((await s.list({bearer})).drafts[0].stale,true);await assert.rejects(s.save(x.request),/STALE_BASE/);x.revoke();const n=x.calls.length;await assert.rejects(s.load({bearer,id}),/FORBIDDEN/);assert.equal(x.calls.length,n);
});
test("local HTTP exposes only admission drafts",async()=>{
 const x=setup(),origin="http://127.0.0.1:4191",h=createAdmissionDraftHandler({origin,drafts:x.service});const req=(path,body,o=origin)=>new Request(origin+path,{method:"POST",headers:{origin:o,authorization:"Bearer "+bearer,"content-type":"application/json"},body:JSON.stringify(body)});
 const {bearer:_,...payload}=x.request,root="/api/admin/admission/drafts/";
 assert.equal((await h(req("/api/admin/admission/submit",{}))).status,404);assert.equal((await h(req("/api/admin/drafts/list",{}))).status,404);assert.equal((await h(req(root+"list",{},"https://example.invalid"))).status,403);assert.equal((await h(req(root+"save",{raw:JSON.stringify({...payload,actorId:user})}))).status,400);
 const r=await h(req(root+"save",{raw:JSON.stringify(payload)}));assert.equal(r.status,200);assert.equal((await r.json()).data.status,"saved");assert.equal((await h(req(root+"load",{id}))).status,200);assert.equal((await h(req(root+"list",{}))).status,200);
});
