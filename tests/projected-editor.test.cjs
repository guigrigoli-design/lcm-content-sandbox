"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {createProjectedEditor,indicators}=require("../tools/admin-center/projected-editor-local.cjs");
const {createSession}=require("../tools/admin-center/central-console-local.cjs");
const {prepareTransfer,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const paths={"data_ic.json":"ic","data_researchers.json":"researchers","data_news.json":"news"};
const students="data_ic.json",members="data_researchers.json",news="data_news.json";
const fresh=()=>({...structuredClone(fixture),sha:"a".repeat(40)});
const list={action:"list"};
function setup(bearer="author"){
  const root=fresh(),state={snapshot:root,parents:[],history:[]},writes=[];
  const d={id:randomUUID(),version:1,baseSha:root.sha,path:members,archived:false,
    contentDigest:"1".repeat(64),lifecycleRevision:0};
  const q={...d,id:randomUUID(),draftId:d.id,relationship:bearer,kind:"editorial"};
  let current=state;
  const s={root,d,q,writes,submitted:false,decision:"pending"};
  s.advance=()=>{
    const {snapshot}=current,student=snapshot.data.ic.students[0];
    const {proposedFiles}=prepareTransfer({...snapshot,index:0,studentDigest:studentFingerprint(student),domain_id:3,
      role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[0]});
    const next=structuredClone(snapshot);
    next.sha=String(current.history.length+1).repeat(40);
    next.data.ic=proposedFiles[students];next.data.researchers=proposedFiles[members];
    current={parents:[...current.parents,snapshot],snapshot:next,history:[...current.history,{}]};
    return next;
  };
  function services(snapshot){
    const stale=d.baseSha!==snapshot.sha;
    const load=async()=>({...d,status:"found",content:JSON.stringify(root.data.researchers)});
    return {readHead:async()=>snapshot.sha,readSnapshot:async()=>structuredClone(snapshot),
      baseline:path=>snapshot.data[paths[path]],
      drafts:{load,save:async arg=>{writes.push(arg);return {status:"saved",version:1};}},
      lifecycle:{catalog:async()=>({drafts:[{...d,stale}]}),
        history:async()=>({...d,stale,status:"found",versions:[d]})},
      queue:{list:async()=>({submissions:s.submitted?[{...q,stale}]:[]}),
        inspect:async()=>({...q,status:"found",inspection:await load()}),
        submit:async arg=>{writes.push(arg);return {status:"submitted"};}},
      decisions:{status:async()=>s.decision==="pending"?{status:"pending"}:{status:"decided",decision:s.decision},
        preview:async()=>({status:"ready",evidenceHash:"evidence"}),
        decide:async arg=>{writes.push(arg);return {status:"decided"};}}};
  }
  const mode="local-test";
  s.send=createProjectedEditor({mode,bearer,projection:()=>current,services,assignment:async()=>"assigned"});
  s.edit=path=>s.send({action:"edit",path});
  s.save=({challenge,rows})=>s.send({action:"save",challenge,rows});
  s.inspect=async()=>{
    const {items:[{ticket}]}=await s.send(list);
    const {challenge}=await s.send({action:"inspect",ticket});
    return {ticket,challenge,confirm:true};
  };
  return s;
}
test("author totals derive from the same pair as the two forms",async()=>{
  const f=setup(),before=await f.send(list);
  assert.deepEqual(before.totals,{students:2,researchers:2,domains:[1,1,0],migrations:0,outdated:0});
  const next=f.advance();
  const {totals}=await f.send(list);
  assert.deepEqual(totals,{students:1,researchers:3,domains:[1,1,1],migrations:1,outdated:1});
  assert.deepEqual((await f.edit(students)).rows,next.data.ic);
  assert.deepEqual((await f.edit(members)).rows,next.data.researchers);
  f.advance();
  assert.deepEqual((await f.send(list)).totals,{students:0,researchers:4,domains:[1,1,2],migrations:2,outdated:1});
});
for(const path of [students,members])test("discard stale save and invalidate its challenge for "+path,async()=>{
  const f=setup(),m=await f.edit(path);f.advance();
  assert.equal((await f.save(m)).status,"outdated");
  await assert.rejects(f.save(m));assert.equal(f.writes.length,0);
});
test("unaffected news form can still save on its own revision",async()=>{
  const f=setup(),m=await f.edit(news);f.advance();m.rows[0].title.pt="Título atualizado";
  await f.save(m);assert.equal(f.writes[0].baseSha,f.root.sha);
});
test("researcher edits retain approved domain and use projected revision",async()=>{
  const f=setup(),next=f.advance(),m=await f.edit(members);
  m.rows.at(-1).role.pt="Pesquisador associado";
  await f.save(m);
  assert.equal(f.writes[0].baseSha,next.sha);
  assert.equal(JSON.parse(f.writes[0].content).at(-1).domain_id,3);
  assert.equal(next.data.researchers.at(-1).role.pt,"Pesquisador");
});
test("previous draft can be read but never edited, submitted or substituted",async()=>{
  const f=setup();f.advance();
  const {items:[x]}=await f.send(list);
  assert.equal(x.status,"outdated");assert.equal(x.editable,false);
  const {ticket}=x;
  const view=await f.send({action:"inspect",ticket});
  assert.equal(view.rows.length,2);assert.equal(view.challenge,undefined);
  for(const action of ["edit","submit","decide"])await assert.rejects(f.send({action,ticket}));
  await assert.rejects(f.send({action:"edit",path:members,ticket}));
  assert.equal(f.writes.length,0);
});
test("old review and submission confirmations lose authority on advancement",async()=>{
  for(const role of ["author","reviewer"]){
    const f=setup(role);f.submitted=role==="reviewer";
    const cmd=await f.inspect();f.advance();
    await assert.rejects(f.send(role==="author"?{...cmd,action:"submit"}:
      {...cmd,action:"decide",reason:"verified_content"}));
    assert.equal(f.writes.length,0);
    if(f.submitted)assert.deepEqual((await f.send(list)).items,[]);
  }
});
test("old decisions remain read-only and pending versions cannot re-enter review",async()=>{
  for(const decision of ["approve","return","pending"]){
    const f=setup();f.submitted=true;f.decision=decision;f.advance();
    const {items}=await f.send(list);assert.equal(items.length,1);
    const [row]=items;assert.equal(row.status,decision==="approve"?"approved":"outdated");
    assert.equal(row.previous,true);assert.equal(row.editable,false);
    assert.equal((await f.send({action:"inspect",ticket:row.ticket})).challenge,undefined);
  }
});
test("history omits tickets, reviewer sees no author counters, logout closes access",async()=>{
  const actor={userId:randomUUID(),sessionId:randomUUID(),role:"administrator",aal:"aal2",active:true,sessionValid:true};
  for(const role of ["author","reviewer"]){
    const f=setup(role);f.submitted=true;f.decision="approve";f.advance();
    const send=createSession({mode:"local-test",role,actor:()=>actor,handler:f.send});
    const result=await send({...list,page:"history"});
    assert.equal(!!result.totals,role==="author");
    assert.equal(result.items.length,1);assert(!Object.hasOwn(result.items[0],"ticket"));
    await send({action:"logout"});await assert.rejects(send({...list,page:"home"}));
  }
});
test("invalid domain or premature attribution to a student cannot produce totals",()=>{
  const a=fresh(),b=fresh();
  a.data.researchers[0].domain_id=4;b.data.ic.students[0].domain_id=2;
  for(const snapshot of [a,b])assert.throws(()=>indicators(snapshot,[],0));
});
