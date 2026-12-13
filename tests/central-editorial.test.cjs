"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createEditorial}=require("../tools/admin-center/central-editorial-local.cjs");
const {createSession}=require("../tools/admin-center/central-console-local.cjs");
const {randomUUID}=require("node:crypto");
function setup(bearer="author"){
  const state={saves:0,submits:0,decisions:0,grant:"first",revision:2,version:1};
  const d={id:randomUUID(),baseSha:"a".repeat(40),path:"data_news.json",contentDigest:"b".repeat(64),
    version:1,lifecycleRevision:2,archived:false,stale:false};
  const row={title:{pt:"Notícia",en:"News",es:"Noticia"}};
  const submission={...d,kind:"editorial",id:randomUUID(),draftId:d.id,relationship:bearer};
  const handler=createEditorial({mode:"local-test",bearer,assignment:async()=>state.grant,
    baseline:()=>[row],readHead:()=>d.baseSha,
    drafts:{load:async()=>({...d,status:"found",content:JSON.stringify([row]),version:state.version}),
      save:async input=>{state.saves++;state.input=input;return {status:"saved",version:1};}},
    lifecycle:{catalog:async()=>({drafts:[d]}),history:async()=>({...d,status:"found",lifecycleRevision:state.revision,versions:[{version:state.version}]})},
    queue:{list:async()=>({submissions:bearer==="author"?[]:[submission]}),
      inspect:async()=>({...submission,status:"found",inspection:{...d,content:JSON.stringify([row])}}),
      submit:async()=>{state.submits++;return {status:"submitted"};}},
    decisions:{status:async()=>({status:"pending"}),preview:async()=>({status:"ready",evidenceHash:"x"}),
      decide:async()=>{state.decisions++;return {status:"decided"};}}});
  const actor={userId:randomUUID(),sessionId:randomUUID(),role:"administrator",aal:"aal2",active:true,sessionValid:true};
  const send=createSession({mode:"local-test",role:bearer,actor:()=>actor,handler});
  const page=bearer==="author"?"mine":"review";
  const call=cmd=>send({page,...cmd});
  const inspect=async()=>{
    const {items:[{ticket}]}=await call({action:"list"});
    const {challenge}=await call({action:"inspect",ticket});return {challenge,ticket,confirm:true};
  };
  return {state,call,inspect};
}
test("server owns draft ID, version and path",async()=>{
  const {state,call}=setup();
  const edit=()=>call({action:"edit",path:"data_news.json"});
  const {challenge,rows}=await edit();
  await assert.rejects(call({action:"save",challenge,rows,path:"data_events.json"}));
  await assert.rejects(call({action:"save",challenge,rows}));
  const next=await edit();
  const cmd={action:"save",challenge:next.challenge,rows};
  await call(cmd);await assert.rejects(call(cmd));
  assert.equal(state.input.expectedVersion,0);assert.equal(state.input.path,"data_news.json");assert.equal(state.saves,1);
});
for(const field of ["revision","version"])test("changed "+field+" blocks submission",async()=>{
  const {state,call,inspect}=setup();
  const cmd=await inspect();state[field]++;
  await assert.rejects(call({action:"submit",...cmd}));assert.equal(state.submits,0);
});
test("draft navigation invalidates editing and confirmation",async()=>{
  const {call}=setup();
  const {rows,challenge}=await call({action:"edit",path:"data_events.json"});
  await call({action:"list",page:"history"});
  await assert.rejects(call({action:"save",rows,challenge}));
  await assert.rejects(call({action:"edit",path:"data_researchers.json"}));
});
test("reviewer cannot edit or decide with a changed appointment",async()=>{
  const {state,call,inspect}=setup("reviewer");
  await assert.rejects(call({action:"edit",path:"data_news.json"}));
  const cmd=await inspect();state.grant="replacement";
  await assert.rejects(call({action:"decide",reason:"verified_content",...cmd}));
  assert.equal(state.decisions,0);state.grant=null;
  assert.deepEqual((await call({action:"list"})).items,[]);
});
test("no free text or decision replay",async()=>{
  const {state,call,inspect}=setup("reviewer");
  await assert.rejects(call({action:"decide",reason:"changes_required",...await inspect(),comment:"test"}));
  const cmd={action:"decide",reason:"changes_required",...await inspect()};
  assert.equal((await call(cmd)).status,"returned");await assert.rejects(call(cmd));
  assert.equal(state.decisions,1);
});
