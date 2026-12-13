"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createExecutorConsole}=require("../tools/admin-center/executor-console-local.cjs");
function fixture(){
  const state={runs:0,active:true,content:"Texto novo",status:"missing",version:1};
  const grant={path:"data_news.json",baseSha:"b".repeat(40),digest:"a".repeat(64),
    authorId:"private-a",reviewerId:"private-r",review:{version:1,lifecycleRevision:0}};
  const sim={executorView:async()=>{
    if(!state.active)throw Error("FORBIDDEN");
    return {grant:{...grant,review:{...grant.review,version:state.version}},status:state.status,
      stages:state.runs?["completed"]:[],rows:[{title:{pt:state.content}}]};
  },simulate:async(input,expected)=>{
    assert.equal(input.id,"private-id");assert.equal(input.digest,grant.digest);
    assert.deepEqual(expected,grant);state.runs++;state.status="completed";
    return {kind:"simulation-only",published:false};
  }};
  const dispatch=createExecutorConsole({mode:"local-test",sim,bearer:"test",assigned:["private-id"],
    baseline:()=>[{title:{pt:"Texto antigo"}}],labels:id=>id==="private-a"?"Autor":"Revisor"});
  const inspect=async()=>{
    const {items}=await dispatch({action:"list"});
    return dispatch({action:"inspect",ticket:items[0].ticket});
  };
  return Object.assign(state,{dispatch,inspect});
}
const command=m=>({action:"simulate",ticket:m.ticket,challenge:m.challenge,confirm:true});
test("bounded presentation and replay refusal",async()=>{
  const f=fixture(),m=await f.inspect();
  assert.deepEqual(m.diff,[{field:"1 · Título · PT",before:"Texto antigo",after:"Texto novo"}]);
  assert.ok(!JSON.stringify(m).includes("private-"));
  const done=await f.dispatch(command(m));
  assert.equal(done.available,false);assert.deepEqual(done.stages,["completed"]);
  await assert.rejects(f.dispatch(command(m)),/CONFIRMATION_REQUIRED/);
  assert.equal((await f.inspect()).challenge,null);assert.equal(f.runs,1);
});
for(const [name,change] of Object.entries({confirm:c=>c.confirm=false,forged:c=>c.ticket="private-id",
  replay:c=>c.challenge="wrong",extra:c=>c.digest="arbitrary"}))test(name,async()=>{
  const f=fixture(),m=await f.inspect(),c=command(m);change(c);
  await assert.rejects(f.dispatch(c),/CONFIRMATION_REQUIRED/);
  await assert.rejects(f.dispatch(command(m)),/CONFIRMATION_REQUIRED/);
  assert.equal(f.runs,0);
});
for(const key of ["version","active","status"])test("changed "+key,async()=>{
  const f=fixture(),m=await f.inspect();
  f[key]={version:2,active:false,status:"active"}[key];
  await assert.rejects(f.dispatch(command(m)),/STALE_BASE|FORBIDDEN/);
  assert.equal(f.runs,0);
});
test("empty change, denied assignment and logout",async()=>{
  const f=fixture();f.content="Texto antigo";assert.equal((await f.inspect()).available,false);
  f.active=false;
  const {items}=await f.dispatch({action:"list"});assert.equal(items[0].status,"blocked");
  assert.equal(items[0].category,undefined);
  await f.dispatch({action:"logout"});
  await assert.rejects(f.dispatch({action:"list"}),/UNAVAILABLE/);
});
test("only one request can consume a confirmation",async()=>{
  const f=fixture(),cmd=command(await f.inspect());
  const pair=await Promise.allSettled([f.dispatch(cmd),f.dispatch(cmd)]);
  assert.equal(pair.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(f.runs,1);
});
