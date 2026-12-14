"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {compare}=require("../tools/admin-center/draft-recovery-local.cjs");
const {build}=require("../tools/admin-center/central-inclusions-local.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const students="data_ic.json",members="data_researchers.json";
function example(path=students){
  const snapshot={...structuredClone(fixture),sha:"a".repeat(40)};
  const original=structuredClone(path===students?fixture.data.ic:fixture.data.researchers);
  const draft=structuredClone(original);
  const plan=()=>compare({path,snapshot,original,draft});
  return {snapshot,original,draft,plan};
}
test("student matching follows Lattes after a move and accepts independent language choices",()=>{
  const {draft,snapshot,plan}=example();
  const [a,b]=draft.students;
  a.bio.pt="Texto desatualizado";b.bio.pt="Texto escolhido";b.bio.en="Not selected";
  const moved=snapshot.data.ic.students.shift();
  snapshot.data.researchers.push({...fixture.data.researchers[0],name:moved.name,lattes:moved.lattes});
  const {changes,select}=plan();
  assert.deepEqual(changes.map(x=>x.status),["linked","compatible","compatible"]);
  assert.throws(()=>select(["apply","apply","keep"]));
  const {rows}=select(["keep","apply","keep"]);
  assert.equal(rows.students.length,1);assert.equal(rows.students[0].name,b.name);
  assert.equal(rows.students[0].bio.pt,b.bio.pt);
  assert.equal(rows.students[0].bio.en,fixture.data.ic.students[1].bio.en);
  assert(!Object.hasOwn(rows.students[0],"domain_id"));
  assert.deepEqual(snapshot.data.ic.students,[fixture.data.ic.students[1]]);
});
test("divergent field requires explicit choice, unrelated current fields and order survive",()=>{
  const {draft,snapshot,plan}=example(members);
  draft[0].role.en="Alternative";draft[0].role.es="Elegido";
  snapshot.data.researchers.reverse();const current=snapshot.data.researchers[1];
  current.role.en="Current";current.domain_id=3;
  const {changes,select}=plan();
  assert.deepEqual(changes.map(x=>x.status),["conflict","compatible"]);
  assert.equal(changes[0].current,"Current");
  assert.throws(()=>select(["","apply"]));
  assert.equal(select(["apply","keep"]).rows[1].role.en,"Alternative");
  const {rows}=select(["keep","apply"]);
  assert.equal(rows[1].role.en,"Current");assert.equal(rows[1].role.es,"Elegido");assert.equal(rows[1].domain_id,3);
});
for(const [status,change] of Object.entries({
  identity:({draft})=>draft[0].lattes="https://lattes.cnpq.br/1234567890123456",
  ambiguous:({snapshot:s})=>s.data.researchers.push(s.data.researchers[0]),
  missing:({snapshot:s})=>s.data.researchers.shift(),
  identical:({snapshot:s,draft})=>s.data.researchers[0].name=draft[0].name,
  photo:({draft})=>draft[0].photo="withdrawn.png"
}))test("refuse a forced selection for "+status,()=>{
  const f=example(members);f.draft[0].name="Nome recuperado";change(f);
  const {changes,select}=f.plan();
  assert(changes.some(c=>c.status===status));assert.throws(()=>select(changes.map(()=>"apply")));
});
test("authorized new document is recovered as a unit, preserving the existing record",()=>{
  const {original,draft,snapshot,plan}=example();
  const record={title:"Edital adicional",date:"2026-02-01",year:2026,link:"https://example.invalid/novo"};
  draft.docs.push(record);
  const {changes,select}=plan();
  assert.equal(changes[0].field,"addition");assert.equal(changes[0].status,"compatible");
  const result=build({...select(["apply"]),path:students,snapshot,previous:original});
  assert.deepEqual(result.docs,[...original.docs,record]);
  snapshot.data.ic.docs.push({...record,title:"Outro nome"});
  assert.equal(plan().changes[0].status,"duplicate");
  assert.throws(()=>plan().select(["apply"]));
});
test("an existing researcher cannot be added back to the student list",()=>{
  const {draft,plan,snapshot}=example();
  draft.students.push({...draft.students[0],lattes:snapshot.data.researchers[0].lattes});
  assert.equal(plan().changes[0].status,"linked");
  assert.throws(()=>plan().select(["apply"]));
});
test("reject empty, malformed or unselected requests, deletion and outside scope",()=>{
  const f=example();f.draft.docs[0].title="Novo título";
  for(const request of [[],["keep"],["apply","apply"],["unknown"],[true],{0:"apply"}])assert.throws(()=>f.plan().select(request));
  f.draft.students.pop();assert.throws(f.plan);
  assert.throws(()=>compare({...f,path:"data_news.json"}));
});
test("history records conflict choices by source position and language without field values",()=>{
  const {draft,snapshot,plan}=example(members);
  draft[0].role.pt="Proposta A";draft[0].role.en="Proposta B";
  const [first]=snapshot.data.researchers;
  first.role.pt="Mudança na base";first.role.en="Changed";
  snapshot.data.researchers.reverse();
  const {select}=plan();
  assert.deepEqual(select(["keep","apply"]).selections,[
    "researchers|1|role|pt|conflict|keep","researchers|1|role|en|conflict|apply"
  ]);
  assert.deepEqual(select(["apply","keep"]).selections,[
    "researchers|1|role|pt|conflict|apply","researchers|1|role|en|conflict|keep"
  ]);
});
