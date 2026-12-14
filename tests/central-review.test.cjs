"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),{join}=require("node:path"),{tmpdir}=require("node:os");
const {randomBytes,randomUUID}=require("node:crypto");
const {openStore}=require("../tools/admin-center/reviewer/checkpoint-store.cjs");
const home={page:"home",action:"list"},history={...home,page:"history"};
async function start(t){
 const {createReviewCenter}=await import("../tools/admin-center/reviewer/center.mjs");
 const state=(await import("./integration/reviewer-demo.mjs")).fixture();
 const dir=fs.mkdtempSync(join(tmpdir(),"lcm-refs-")),key=randomBytes(32);
 let db;
 t.after(()=>{db?.close();fs.rmSync(dir,{recursive:true,force:true});});
 function restart(){
  db?.close();db=openStore(dir,key);
  return createReviewCenter({...state.config,checkpoints:db});
 }
 const send=restart();
 const {id,mandate}=state.items[0],ref={id,mandate,page:"received"};
 const {view}=await send({...ref,action:"open"});
 const save={...ref,action:"save",attempt:randomUUID()};
 const write={...save,action:"write",binding:view.binding,decision:"approve",reasonCode:"verified_content"};
 return {state,dir,key,restart,send,ref,save,write};
}
test("03G.6H trusted capabilities, session changes and read-only routes",async t=>{
 const {send,save,state}=await start(t);
 assert.deepEqual(await send(home),{section:"received",profile:"Revisor",title:"Revisão editorial",work:3,history:0,checking:0});
 for(const cmd of [{...home,role:"reviewer"},{...home,page:"execution"},{...save,page:"history"},{...save,page:"checking"}])await assert.rejects(send(cmd));
 const s=await state.config.authorize();
 s.role="author";await assert.rejects(send(home));s.role="reviewer";
 s.aal="aal1";await assert.rejects(send(home));s.aal="aal2";
 s.sessionId=randomUUID();await assert.rejects(send(home));
});
test("03G.6H ambiguous response, restart, confirmed history, revoked scope",async t=>{
 const {send,save,write,restart,state,dir,key}=await start(t);
 await send(save);state.lose=true;await assert.rejects(send(write));
 const bytes=fs.readFileSync(join(dir,"review.sqlite"));
 for(const secret of [key,save.id,save.mandate,save.attempt,state.items[0].title,"synthetic",write.binding])assert.equal(bytes.includes(secret),false);
 const {userId,sessionId}=await state.config.authorize();
 const other=openStore(dir,randomBytes(32));
 try{assert.throws(()=>other.get([userId,sessionId,save.id,save.mandate].join("/")));}finally{other.close();}
 const again=restart();
 await assert.rejects(again(write));await assert.rejects(again(save));
 state.unavailable=true;assert.equal((await again(home)).checking,1);
 assert.equal((await again(history)).items.length,0);
 state.unavailable=false;assert.equal((await again(home)).work,2);
 assert.equal((await again(history)).items[0].decision,"approve");
 assert.equal(state.receipts.size,1);
 state.items[0].revoked=true;
 assert.equal((await again(history)).items.length,0);
 await assert.rejects(again({...save,action:"read"}));
});
test("03G.6H restart after reservation alone cannot release a send",async t=>{
 const {send,save,write,restart}=await start(t);
 await send(save);
 const next=restart();await assert.rejects(next(write));
 assert.equal((await next(home)).checking,1);
 await next({action:"logout"});await assert.rejects(next(home));
});
test("03G.6H separate connections compete for one reservation and claim",async t=>{
 const {dir,key}=await start(t);
 const a=openStore(dir,key),b=openStore(dir,key),attempt=randomUUID();
 try{
  assert(a.reserve("test",attempt));assert(!b.reserve("test",randomUUID()));
  assert(!b.claim("test",randomUUID()));assert(b.claim("test",attempt));assert(!a.claim("test",attempt));
  assert(a.get("test").sent);
 }finally{a.close();b.close();}
 fs.chmodSync(dir,0o755);assert.throws(()=>openStore(dir,key));
});
test("03G.6H another Node process can recover the same reference, never submit again",async t=>{
 const {dir,key,send,save,write,state}=await start(t);
 await send(save);await send(write);
 const {userId,sessionId}=await state.config.authorize();
 const input=JSON.stringify({dir,key:key.toString("hex"),scope:[userId,sessionId,save.id,save.mandate].join("/"),attempt:save.attempt});
 const script=`
  const {openStore}=require("./tools/admin-center/reviewer/checkpoint-store.cjs");
  const {dir,key,scope,attempt}=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
  const store=openStore(dir,Buffer.from(key,"hex"));
  const ref=store.get(scope);
  if(ref.attempt!==attempt||!ref.sent||store.claim(scope,attempt))process.exitCode=1;
  store.close();
 `;
 const child=require("node:child_process").spawnSync(process.execPath,["--require","./tests/no-network.cjs","-e",script],
  {input,cwd:join(__dirname,".."),timeout:10000});
 assert.equal(child.status,0);
});
test("03G.6H exported exercise is standalone and ephemeral",()=>{
 const html=require("./integration/export-central-review.cjs").exportCentral();
 assert.doesNotMatch(html,/fetch\(|sessionStorage|localStorage|type="password"|<script[^>]+src=|<link[^>]+href=/);
 assert.match(html,/default-src 'none'/);
 assert.match(html,/Reiniciar demonstração/);
});

test("03G.6I dashboard discards revoked, expired or removed mandate during classification",async()=>{
 const {createReviewCenter}=await import("../tools/admin-center/reviewer/center.mjs");
 const {fixture}=await import("./integration/reviewer-demo.mjs");
 for(const change of ["revoked","expired","removed"]){
  const state=fixture(),authorize=state.config.authorize;
  let hook=null;
  const send=createReviewCenter({...state.config,authorize:async()=>{
   const session=await authorize();hook?.(session);return session;
  }});
  const {id,mandate}=state.items[0],ref={id,mandate,page:"received"};
  const {view}=await send({...ref,action:"open"});
  const save={...ref,action:"save",attempt:randomUUID()};
  await send(save);
  await send({...save,action:"write",binding:view.binding,decision:"approve",reasonCode:"verified_content"});
  let calls=0;
  hook=()=>{if(++calls===2){
   if(change==="revoked")state.items[0].revoked=true;
   if(change==="expired")state.items[0].expiresAt=0;
   if(change==="removed")state.items.shift();
  }};
  assert.deepEqual(await send(home),{section:"received",profile:"Revisor",title:"Revisão editorial",work:2,history:0,checking:0},change);
  assert.equal((await send(history)).items.length,0);
  assert.equal(state.receipts.size,1);
 }
});
test("03G.6I dashboard does not suppress active-mandate or session authorization failures",async()=>{
 const {createReviewCenter}=await import("../tools/admin-center/reviewer/center.mjs");
 const {fixture}=await import("./integration/reviewer-demo.mjs");
 for(const change of ["transient","session","aal","role"]){
  const state=fixture(),authorize=state.config.authorize;
  let hook=null;
  const send=createReviewCenter({...state.config,authorize:async()=>{
   const session=await authorize();hook?.(session);return session;
  }});
  const {id,mandate}=state.items[0],ref={id,mandate,page:"received"};
  const {view}=await send({...ref,action:"open"});
  const save={...ref,action:"save",attempt:randomUUID()};
  await send(save);
  await send({...save,action:"write",binding:view.binding,decision:"approve",reasonCode:"verified_content"});
  let calls=0;
  hook=session=>{if(++calls===2){
   if(change==="transient")throw Error("TRANSIENT_AUTH_FAILURE");
   if(change==="session")session.sessionId=randomUUID();
   if(change==="aal")session.aal="aal1";
   if(change==="role")session.role="author";
  }};
  await assert.rejects(send(home),change==="transient"?/TRANSIENT_AUTH_FAILURE/:/BLOCKED/);
  assert.equal(state.receipts.size,1);
 }
});
