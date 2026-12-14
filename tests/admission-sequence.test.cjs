"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {randomUUID}=require("node:crypto"),{DatabaseSync}=require("node:sqlite");
const {prepareTransfer,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const {restoreSequence,revalidate}=require("../tools/content-review/admission-sequence-local.cjs");
const {openJournal,hash,files}=require("../tools/content-review/admission-journal-local.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
function proposal(s,index,domain_id=2){
  const input={index,studentDigest:studentFingerprint(s.data.ic.students[index]),domain_id,
    role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:s.assets.members[0]};
  const {proposedFiles}=prepareTransfer({...s,...input});
  const id=randomUUID(),baseSha=s.sha,evidenceHash=hash([id,input,baseSha]);
  const plan={before:[hash(s.data.ic),hash(s.data.researchers)],baseSha,id,evidenceHash,prints:files.map(k=>hash(proposedFiles[k])),digest:hash([id,evidenceHash,proposedFiles])};
  return {id,baseSha,input,plan,evidenceHash,proposedFiles,status:"approved",version:1,name:s.data.ic.students[index].name};
}
function setup(t){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"admission-sequence-"));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const initial={...structuredClone(fixture),sha:"b".repeat(40),stage:"local-rehearsal",schema:"three-domains-v1"};
  const first=proposal(initial,0),other=proposal(initial,1),sources=[first,other],journal=openJournal(directory);
  t.after(()=>journal.close());
  const load=async s=>structuredClone(sources.filter(x=>x.baseSha===s.sha));
  const restore=()=>restoreSequence({mode:"local-test",directory,initial,load});
  const apply=x=>journal.apply(x.plan,randomUUID(),x.proposedFiles);
  const confirm=x=>journal.reconcile(x.plan,randomUUID(),journal.inspect(x.plan).snapshot,"PAIR_CONFIRMED");
  const advance=(x,s=initial)=>journal.advance(x.plan,hash([s.data,s.assets]));
  const commit=(x=first,s=initial)=>{apply(x);confirm(x);return advance(x,s);};
  const sql=statement=>{const db=new DatabaseSync(path.join(directory,"admission.sqlite"));try{db.exec(statement);}finally{db.close();}};
  return {directory,initial,first,other,sources,restore,journal,apply,confirm,advance,commit,sql};
}
test("two successive pairs preserve all prior records, domain and ordering after restart",async t=>{
  const f=setup(t),a=f.commit(),middle=await f.restore();
  assert.equal(middle.snapshot.sha,a);assert.notEqual(a,f.initial.sha);
  assert.equal(middle.suggestions.length,1);
  assert.equal(middle.suggestions[0].input.index,0);
  assert.equal(middle.suggestions[0].input.studentDigest,f.other.input.studentDigest);
  assert.equal(middle.suggestions[0].input.domain_id,2);
  assert.throws(()=>f.apply(f.other),/STALE_BASE/);
  const next=proposal(middle.snapshot,0,3);f.sources.push(next);
  const b=f.commit(next,middle.snapshot);
  f.journal.close();
  const final=await f.restore();
  assert.equal(final.snapshot.sha,b);assert.notEqual(a,b);
  assert.equal(final.history.length,2);assert.deepEqual(final.suggestions,[]);
  assert.deepEqual(final.snapshot.data.ic,{...fixture.data.ic,students:[]});
  assert.deepEqual(final.snapshot.data.researchers.slice(0,-1),middle.snapshot.data.researchers);
  assert.deepEqual(final.snapshot.data.researchers.slice(-2).map(r=>r.domain_id),[2,3]);
  assert.deepEqual(f.initial.data,fixture.data);
  assert.deepEqual(await f.restore(),final);
});
test("no advance before confirmation, on replay, or from a fork",async t=>{
  const f=setup(t);f.apply(f.first);
  assert.throws(()=>f.advance(f.first),/NOT_RECONCILED/);
  assert.equal((await f.restore()).history.length,0);
  f.confirm(f.first);f.advance(f.first);
  assert.throws(()=>f.advance(f.first),/STALE_BASE/);
  const alternate=proposal({...f.initial,sha:"a".repeat(40)},1);
  assert.throws(()=>f.apply(alternate),/STALE_BASE/);
});
test("failed and independently reconciled pair cannot advance",async t=>{
  const f=setup(t);
  f.sql("CREATE TRIGGER stop BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'fault'); END");
  assert.throws(()=>f.apply(f.first),/PAIR_NOT_CONFIRMED/);
  const {plan}=f.first;
  f.journal.reconcile(plan,randomUUID(),f.journal.inspect(plan).snapshot,"FAILURE_CONFIRMED");
  assert.throws(()=>f.advance(f.first),/NOT_RECONCILED/);
  assert.equal((await f.restore()).snapshot.sha,f.initial.sha);
});
for(const [label,change] of Object.entries({
  source:f=>f.sources.shift(),approval:f=>f.first.status="pending",evidence:f=>f.first.evidenceHash=hash("other"),
  baseline:f=>f.initial.data.ic.students.reverse(),output:f=>f.first.proposedFiles[files[1]].pop(),
  receipt:f=>f.sql("DELETE FROM receipts WHERE path='data_researchers.json'"),
  reconciliation:f=>f.sql("DELETE FROM checks"),chain:f=>f.sql("UPDATE revisions SET child='other'")
}))test("recovery refuses changed "+label,async t=>{
  const f=setup(t);f.commit();change(f);
  await assert.rejects(f.restore());
});
test("conflicts on changed student, duplicate identity or withdrawn photograph block reuse",t=>{
  const f=setup(t),s=structuredClone(f.initial),{input}=f.other;
  s.data.ic.students[1].year++;
  assert.equal(revalidate(s,input).conflict,"STUDENT_CHANGED");
  const a=structuredClone(f.initial);
  a.data.researchers[0].lattes=a.data.ic.students[1].lattes;
  assert.equal(revalidate(a,input).conflict,"DUPLICATE_IDENTITY");
  assert.equal(revalidate(f.initial,{...input,photo:"no-longer-approved.png"}).conflict,"INVALID_RESEARCHER");
});
test("a second reservation must start from both confirmed outputs, even with the correct revision identifier",async t=>{
  const f=setup(t),child=f.commit();
  const stale=proposal({...f.initial,sha:child},1);
  assert.throws(()=>f.apply(stale),/BASE_CHANGED/);
  const {snapshot}=await f.restore();
  const current=proposal(snapshot,0);
  current.plan.before[1]=hash("unrelated");
  assert.throws(()=>f.apply(current),/BASE_CHANGED/);
  assert.equal(f.journal.inspect(current.plan).status,"missing");
});
test("multiple live proposals for the same remaining student require manual resolution",async t=>{
  const f=setup(t);f.sources.push(proposal(f.initial,1,1));
  f.commit();
  const {suggestions}=await f.restore();
  assert.equal(suggestions.length,1);
  assert.equal(suggestions[0].conflict,"MULTIPLE_PROPOSALS");
  assert.equal(suggestions[0].input,undefined);
});
test("a second worker advancing during historical replay invalidates the partial projection",async t=>{
  const f=setup(t);f.commit();
  const {snapshot}=await f.restore();
  const second=proposal(snapshot,0);f.sources.push(second);
  await assert.rejects(restoreSequence({mode:"local-test",directory:f.directory,initial:f.initial,
    load:async()=>{f.commit(second,snapshot);return f.sources.filter(x=>x.baseSha===f.initial.sha);}}),/STALE_BASE/);
  assert.equal((await f.restore()).history.length,2);
});
