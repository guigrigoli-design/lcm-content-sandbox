"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {createAdmission}=require("../tools/admin-center/central-admission-local.cjs");
const {createSession}=require("../tools/admin-center/central-console-local.cjs");
const {prepareTransfer,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const role={pt:"Pesquisador",en:"Researcher",es:"Investigador"};
const form={domain_id:2,role,photo:fixture.assets.members[0]};
const student=fixture.data.ic.students[1];
const input={...form,index:1,studentDigest:studentFingerprint(student)};
const baseSha="b".repeat(40),mode="local-test";
function author(){
  const state={s:structuredClone(fixture),head:baseSha,drafts:[],writes:[]};
  const api=createAdmission({mode,bearer:"author",readSnapshot:async()=>({...state.s,sha:baseSha}),readHead:async()=>state.head,
    queue:{list:async()=>({submissions:[]})},lifecycle:{catalog:async()=>({drafts:state.drafts})},
    drafts:{save:async x=>{
      prepareTransfer({...state.s,...x.input});
      state.writes.push(x);return {status:"saved",version:1};
    }}});
  const open=async()=>{
    const {candidates}=await api.handle({action:"list"});
    const {ticket}=candidates.find(x=>x.name===student.name);
    const {challenge}=await api.handle({action:"edit",ticket});
    return {action:"save",ticket,challenge,...form};
  };
  return {state,open,send:api.handle};
}
test("central migration uses original identity, exact fields, single confirmation, unchanged source",async()=>{
  const {open,send,state}=author();
  for(const extra of [{domain_id:0},{domain_id:"1"},{domain_id:4},{role:{...role,en:"  "}},{role:{pt:"X"}},
      {photo:student.photo},{index:0},{lattes:"other"},{studentDigest:"a".repeat(64)},{comment:"free"}]){
    await assert.rejects(send({...await open(),...extra}));
  }
  assert.equal(state.writes.length,0);
  const cmd=await open();assert.equal((await send(cmd)).status,"saved");
  await assert.rejects(send(cmd));
  assert.deepEqual(state.writes[0].input,input);assert.deepEqual(state.s,fixture);
});
test("central migration blocks changed student, baseline drift and competing private draft",async()=>{
  for(const mutate of [s=>s.s.data.ic.students.reverse(),s=>s.head="c".repeat(40),
    s=>s.drafts.push({id:"another",studentDigest:input.studentDigest,baseSha})]){
    const {open,send,state}=author(),cmd=await open();mutate(state);
    await assert.rejects(send(cmd));assert.equal(state.writes.length,0);
  }
});
test("central migration rejects name or Lattes already present in researchers",async()=>{
  for(const field of ["name","lattes"]){
    const {open,send,state}=author();
    state.s.data.researchers[0][field]=student[field];
    assert.equal((await send(await open())).reason,"DUPLICATE_IDENTITY");assert.equal(state.writes.length,0);
  }
});
test("migration renders both changes and binds the review to two current assignments",async()=>{
  const proposal={...prepareTransfer({...fixture,...input}),admissionEffective:false};
  const grants={"data_ic.json":"a","data_researchers.json":"b"};
  const row={kind:"admission",id:"one",draftId:"draft",version:1,baseSha,contentDigest:"digest",relationship:"reviewer"};
  let calls=0;
  const {handle}=createAdmission({mode,bearer:"reviewer",assignment:async path=>grants[path],readHead:async()=>baseSha,
    queue:{list:async()=>({submissions:[row]}),inspect:async()=>({...row,status:"found",inspection:{proposal,studentDigest:input.studentDigest}})},
    decisions:{status:async()=>({status:"pending"}),preview:async()=>({status:"ready",evidenceHash:"hash",contentDigest:"digest"}),
      decide:async x=>{assert.equal(x.approvedEvidenceHash,"hash");calls++;return {status:"decided"};}}});
  const inspect=async()=>{
    const {items:[{ticket}]}=await handle({action:"list"});
    const m=await handle({action:"inspect",ticket});
    assert.deepEqual(m.student,student);assert.equal(m.admittedResearcher.domain_id,2);
    assert.deepEqual(m.counts,{studentsBefore:2,studentsAfter:1,researchersBefore:2,researchersAfter:3});
    return {ticket,action:"decide",challenge:m.challenge,confirm:true,reason:"verified_content"};
  };
  const cmd=await inspect();grants["data_ic.json"]="new";
  await assert.rejects(handle(cmd));
  await assert.rejects(handle({...await inspect(),reason:"other"}));
  const approved=await inspect();assert.equal((await handle(approved)).status,"approved");
  await assert.rejects(handle(approved));assert.equal(calls,1);
  delete grants["data_researchers.json"];assert.deepEqual((await handle({action:"list"})).items,[]);
});
test("migration page excludes execution profiles and forbids an author decision",async()=>{
  const actor=()=>({userId:"1".repeat(8)+"-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",
    role:"administrator",aal:"aal2",active:true,sessionValid:true});
  const session=role=>createSession({mode,role,actor,handler:async()=>({items:[]}),admission:{handle:async()=>({}),clear(){}}});
  for(const key of ["executor","manager","reconciler"])assert.throws(()=>session(key));
  await assert.rejects(session("author")({page:"admission",action:"decide"}));
  await assert.rejects(session("reviewer")({page:"admission",action:"save"}));
});
