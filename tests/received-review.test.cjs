"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const fixture=async()=>(await import("./integration/reviewer-demo.mjs")).fixture();
async function start(s){
 const {items}=await s.send({action:"list"});
 const {id,mandate}=items[0],ref={id,mandate};
 const {view}=await s.send({action:"open",...ref});
 return {...ref,binding:view.binding};
}
test("03G.6G queue hides expired titles, references to credentials and free text decisions",async()=>{
 const s=await fixture();
 const {items}=await s.send({action:"list"});
 assert.equal(items.length,5);
 assert.deepEqual(items.slice(3).map(x=>[x.state,x.title]),[["expired",""],["revoked",""]]);
 assert.deepEqual(Object.keys(items[0]).sort(),["expiresAt","id","kind","mandate","state","title","version"]);
 for(const {id,mandate} of items.slice(3))await assert.rejects(s.send({action:"open",id,mandate}));
 const {id,mandate}=items[0];
 for(const extra of [{id:randomUUID()},{mandate:randomUUID()},{userId:randomUUID()},{comment:"x"}]){
  await assert.rejects(s.send({action:"open",id,mandate,...extra}));
 }
});
test("03G.6G two concurrent sends issue one decision and preserve one checkpoint",async()=>{
 const s=await fixture(),{id,mandate,binding}=await start(s),attempt=randomUUID();
 const ref={id,mandate,attempt};
 await s.send({action:"save",...ref});
 const cmd={action:"write",...ref,binding,decision:"approve",reasonCode:"verified_content"};
 await assert.rejects(s.send({...cmd,reasonCode:"invalid_content"}));
 await assert.rejects(s.send({...cmd,decision:"publish"}));
 const results=await Promise.allSettled([s.send(cmd),s.send(cmd)]);
 assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
 assert.equal(s.receipts.size,1);
 assert.deepEqual(await s.send({action:"open",id,mandate}),{previous:ref});
 await assert.rejects(s.send({action:"read",...ref,attempt:randomUUID()}));
 await assert.rejects(s.send({...cmd,comment:"no"}));
});
test("03G.6G revocation and logout block pending requests",async()=>{
 const s=await fixture(),{id,mandate,binding}=await start(s);
 const ref={id,mandate,attempt:randomUUID()};
 await s.send({action:"save",...ref});
 s.items[0].revoked=true;
 await assert.rejects(s.send({action:"write",...ref,binding,decision:"approve",reasonCode:"verified_content"}));
 assert.equal(s.receipts.size,0);
 await s.send({action:"logout"});
 await assert.rejects(s.send({action:"list"}));
});
test("03G.6G checkpoint recovery never resends on missing server response",async()=>{
 const s=await fixture(),{id,mandate,binding}=await start(s);
 const ref={id,mandate,attempt:randomUUID()};
 await s.send({action:"save",...ref});s.lose=true;
 const cmd={action:"write",...ref,binding,decision:"return",reasonCode:"changes_required"};
 await assert.rejects(s.send(cmd));
 const {result}=await s.send({action:"read",...ref});
 assert.equal(result.decision,"return");
 assert.equal(s.actions.filter(x=>x==="write").length,1);
 await assert.rejects(s.send(cmd));
});
test("03G.6G offline exercise has no session requests, external assets or persistent store",()=>{
 const html=require("./integration/export-review.cjs").exportReview();
 assert.doesNotMatch(html,/fetch\(|sessionStorage|localStorage|type="password"|<script[^>]+src=|<link[^>]+href=/);
 assert.match(html,/default-src 'none'/);
});
