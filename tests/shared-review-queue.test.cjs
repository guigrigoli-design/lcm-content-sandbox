"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const head="a".repeat(40),binding="b".repeat(64),stamp=1000;
const home={page:"home",action:"list"},received={page:"received",action:"list"};
async function fixture(){
 const {createSharedQueue}=await import("../tools/admin-center/reviewer/shared-queue.mjs");
 const {createReviewCenter}=await import("../tools/admin-center/reviewer/center.mjs");
 const checkpoints=new Map(),receipts=new Map(),sessions={
  a:{userId:uid(1),sessionId:uid(11),role:"author",aal:"aal2"},
  a2:{userId:uid(1),sessionId:uid(12),role:"author",aal:"aal2"},
  b:{userId:uid(2),sessionId:uid(21),role:"reviewer",aal:"aal2"},
  b2:{userId:uid(2),sessionId:uid(22),role:"reviewer",aal:"aal2"},
  c:{userId:uid(3),sessionId:uid(31),role:"reviewer",aal:"aal2"},
  d:{userId:uid(4),sessionId:uid(41),role:"author",aal:"aal2"}
 };
 function row(n,a,r,mandate=true){
  return {id:uid(100+n),authorId:sessions[a].userId,authorSession:sessions[a].sessionId,
   reviewerId:sessions[r].userId,baseSha:head,kind:"news",version:1,title:"Proposal "+n,decided:false,
   mandate:mandate?{id:uid(200+n),reviewerId:sessions[r].userId,reviewerSession:sessions[r].sessionId,
    grantedAt:500,expiresAt:1500,revoked:false}:null};
 }
 const rows=[row(1,"a","b"),row(2,"a","c"),row(3,"d","b"),row(4,"d","c",false)];
 const state={head,rows,stamp,hook:null,lose:false,dispatches:0};
 const config={mode:"local-test",verifySession:async t=>sessions[t],
  readHead:async()=>state.head,loadSnapshot:async ctx=>{
   assert.equal(ctx.aal,"aal2");assert(Object.isFrozen(ctx));
   const snapshot={head:state.head,rows:structuredClone(rows)};state.hook?.();return snapshot;
  },checkpoints,now:()=>state.stamp};
 const queue=createSharedQueue(config);
 async function allowed(input){
  const {items}=await queue.reviewer(input.bearer);
  assert(items.some(x=>x.id===input.id&&x.mandate===input.mandate));
  return rows.find(r=>r.id===input.id);
 }
 const writer={
  async inspect(input){
   const row=await allowed(input);assert(!row.decided);
   return {id:row.id,version:row.version,path:"data_news.json",binding,content:[]};
  },
  async decide(input){
   const row=await allowed(input);
   // Synchronous synthetic commit after the final authorization check.
   assert(!row.decided&&!receipts.has(row.id));assert.equal(input.binding,binding);
   state.dispatches++;
   const receipt={id:row.id,attempt:input.attempt,decisionId:randomUUID(),decision:input.decision,reasonCode:input.reasonCode};
   row.decided=true;receipts.set(row.id,receipt);
   if(state.lose)throw Error("REVIEW_COMMIT_UNCONFIRMED");
   return receipt;
  }
 };
 const reader={async recover(input){
  const row=await allowed(input),r=receipts.get(row.id);
  return r?.attempt===input.attempt?{...r,state:"confirmed",mayRetry:false}:{state:r?"unmatched":"not_visible",mayRetry:false};
 }};
 function desk(bearer){
  return createReviewCenter({mode:"local-test",authorize:()=>queue.reviewer(bearer),writer,reader,checkpoints,now:config.now});
 }
 return {queue,desk,state,sessions,rows,checkpoints,receipts,config};
}
const ref=r=>({page:"received",id:r.id,mandate:r.mandate.id});
async function prepare(send,r){
 const base=ref(r),{view}=await send({...base,action:"open"});
 return {...base,action:"save",attempt:randomUUID(),binding:view.binding};
}
const reservation=({binding,...cmd})=>cmd;
const decision=x=>({...x,action:"write",decision:"approve",reasonCode:"verified_content"});

test("03G.6J trusted shared queue projects only the actor and designated session",async()=>{
 const {queue,rows,desk}=await fixture();
 assert.deepEqual((await queue.author("a")).items.map(x=>x.id),[rows[0].id,rows[1].id]);
 assert.deepEqual((await queue.author("d")).items.map(x=>x.id),[rows[2].id,rows[3].id]);
 assert.deepEqual((await queue.author("a2")).items,[]);
 assert.deepEqual((await desk("b")(received)).items.map(x=>x.id),[rows[0].id,rows[2].id]);
 assert.deepEqual((await desk("c")(received)).items.map(x=>x.id),[rows[1].id]);
 assert.deepEqual((await desk("b2")(received)).items,[]);
 const exposed=JSON.stringify(await queue.author("a"));
 for(const key of ["reviewerId","reviewerSession","mandate","bearer","attempt","decisionId"])assert(!exposed.includes(key));
 await assert.rejects(queue.author("b"),/QUEUE_BLOCKED/);
 await assert.rejects(desk("a")(home),/QUEUE_BLOCKED/);
 await assert.rejects(desk("b")({...ref(rows[1]),action:"open"}),/REVIEW_BLOCKED/);
 await assert.rejects(desk("b2")({...ref(rows[0]),action:"open"}),/REVIEW_BLOCKED/);
});
test("03G.6J revoked, future, expired and stale-head mandates disappear",async()=>{
 const {desk,queue,state,rows}=await fixture();
 const send=desk("b");
 assert.equal((await send(home)).work,2);
 rows[0].mandate.revoked=true;
 rows[2].mandate.grantedAt=1100;
 assert.equal((await send(home)).work,0);
 rows[0].mandate.revoked=false;rows[2].mandate.grantedAt=500;
 state.stamp=1500;assert.equal((await send(home)).work,0);
 state.stamp=1000;state.head="c".repeat(40);
 assert.equal((await send(home)).work,0);
 assert.equal((await queue.author("a")).items[0].state,"submitted");
});
test("03G.6J changes in identity or head during loading fail closed",async()=>{
 for(const change of ["session","user","role","aal","head"]){
  const {desk,state,sessions}=await fixture();
  state.hook=()=>{
   if(change==="head")state.head="d".repeat(40);
   if(change==="session")sessions.b.sessionId=uid(99);
   if(change==="user")sessions.b.userId=uid(99);
   if(change==="role")sessions.b.role="author";
   if(change==="aal")sessions.b.aal="aal1";
  };
  await assert.rejects(desk("b")(home),/QUEUE_BLOCKED/);
 }
});
test("03G.6J malformed shared rows and duplicate identities fail closed",async()=>{
 for(const mutate of [
  r=>r.push(structuredClone(r[0])),
  r=>{r[1].mandate.id=r[0].mandate.id;},
  r=>{r[0].reviewerId=r[0].authorId;},
  r=>{r[0].mandate.reviewerId=uid(99);},
  r=>{r[0].mandate.reviewerSession=r[0].authorSession;},
  r=>{r[0].decided="false";}
 ]){
  const {desk,rows}=await fixture();mutate(rows);
  await assert.rejects(desk("b")(home),/QUEUE_BLOCKED/);
 }
});
test("03G.6J one reservation across desk instances and one terminal synthetic decision",async()=>{
 const {desk,queue,rows,state,receipts,checkpoints}=await fixture();
 const a=desk("b"),b=desk("b"),r=rows[0];
 const p=await prepare(a,r),q=await prepare(b,r);
 const saved=await Promise.allSettled([a(reservation(p)),b(reservation(q))]);
 assert.equal(saved.filter(x=>x.status==="fulfilled").length,1);
 const winner=saved[0].status==="fulfilled"?[a,p]:[b,q],loser=winner[0]===a?[b,q]:[a,p];
 await assert.rejects(loser[0](decision(loser[1])));
 await winner[0](decision(winner[1]));
 assert.equal(state.dispatches,1);assert.equal(receipts.size,1);
 assert.equal((await queue.author("a")).items[0].state,"decided");
 await assert.rejects(winner[0](decision(winner[1])));
 // With no checkpoint a terminal proposal is not offered for resubmission.
 checkpoints.clear();
 assert.equal((await desk("b")(home)).work,1);
 await assert.rejects(desk("b")({...ref(r),action:"open"}));
});
test("03G.6J lost reply recovers only in origin session while mandate remains active",async()=>{
 const {desk,queue,rows,state,sessions}=await fixture();
 const r=rows[0],send=desk("b"),p=await prepare(send,r);
 await send(reservation(p));state.lose=true;
 await assert.rejects(send(decision(p)),/REVIEW_COMMIT_UNCONFIRMED/);
 const restarted=desk("b");
 assert.equal((await restarted(home)).history,1);
 assert.equal((await restarted({page:"history",action:"list"})).items[0].decision,"approve");
 assert.equal((await desk("b2")(home)).history,0);
 await assert.rejects(desk("b2")({...ref(r),action:"read",attempt:p.attempt}));
 await assert.rejects(desk("c")({...ref(r),action:"read",attempt:p.attempt}));
 assert.equal((await queue.author("a")).items[0].state,"decided");
 assert.equal(state.dispatches,1);
 r.mandate.revoked=true;
 assert.equal((await restarted(home)).history,0);
 await assert.rejects(restarted({...ref(r),action:"read",attempt:p.attempt}));
 // Even a hypothetical new session assignment may not reopen a terminal decision.
 r.mandate={...r.mandate,id:randomUUID(),revoked:false,reviewerSession:sessions.b2.sessionId};
 assert.equal((await desk("b2")(home)).work,0);
});
test("03G.6J revoked mandate after checkpoint reservation never dispatches",async()=>{
 const {desk,rows,state}=await fixture(),r=rows[0],send=desk("b"),p=await prepare(send,r);
 await send(reservation(p));r.mandate.revoked=true;
 await assert.rejects(send(decision(p)));
 assert.equal(state.dispatches,0);
 assert.equal((await send(home)).work,1);
});
