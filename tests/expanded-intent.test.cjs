"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createIntentService}=require("../tools/content-review/expanded-intent.cjs");
const {createExpandedReviewGate}=require("../tools/content-review/expanded-gate.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const sha="a".repeat(40),actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const raw=JSON.stringify({path:"data_intro.json",baseSha:sha,content:JSON.stringify({...fixture.data.intro,pt:"Texto revisado"})});
const verifySession=async()=>actor,readHead=async()=>sha;
const gate=createExpandedReviewGate({verifySession,readHead,readSnapshot:async()=>({sha,...fixture})});
async function setup(overrides={}){
 const records=[],reserved=new Set(),p=await gate.prepare({bearer:"synthetic",raw});
 const journal={reserve:async r=>{if(reserved.has(r.digest))return false;reserved.add(r.digest);records.push(r);return true;},record:async r=>{records.push(r);return true;}};
 const service=createIntentService({prepare:gate.prepare,verifySession,readHead,journal,...overrides});
 return {service,records,p,args:{bearer:"synthetic",raw,confirmedDigest:p.digest}};
}
test("intent rehearses only, reserves and audits manifest",async()=>{
 const {service,records,args}=await setup(),m=await service.rehearse(args);
 assert.equal(m.remoteEffects,false);assert.equal(m.writeEnabled,false);assert.equal(m.operations.length,5);
 assert.equal(records[0].sessionId,actor.sessionId);assert.equal(records[1].state,"rehearsed");assert.match(records[1].manifestDigest,/^[a-f0-9]{64}$/);
 assert.equal(Object.hasOwn(m,"content"),false);assert.equal(Object.hasOwn(m,"sessionId"),false);
 await assert.rejects(service.rehearse(args),/DUPLICATE_OR_PENDING/);
});
test("confirmation must match freshly prepared digest",async()=>{
 const {service,records,args}=await setup();await assert.rejects(service.rehearse({...args,confirmedDigest:"b".repeat(64)}),/INVALID_CONFIRMATION/);assert.equal(records.length,0);
});
test("actor and HEAD rechecked before reservation",async()=>{
 for(const overrides of [{verifySession:async()=>({...actor,aal:"aal1"})},{readHead:async()=>"b".repeat(40)}]){
  const {service,records,args}=await setup(overrides);await assert.rejects(service.rehearse(args),/FORBIDDEN|STALE_BASE/);assert.equal(records.length,0);
 }
});
test("audit failure after reservation stops and marks inspection",async()=>{
 const events=[];const {service,args}=await setup({journal:{reserve:async()=>true,record:async r=>{events.push(r);return r.state==="inspection_required";}}});
 await assert.rejects(service.rehearse(args),/INSPECTION_REQUIRED/);assert.deepEqual(events.map(r=>r.state),["rehearsed","inspection_required"]);
});
test("head drift after reservation marks inspection",async()=>{
 let n=0;const {service,records,args}=await setup({readHead:async()=>++n===1?sha:"b".repeat(40)});
 await assert.rejects(service.rehearse(args),/INSPECTION_REQUIRED/);assert.equal(records.at(-1).state,"inspection_required");
});
test("modified candidate payload cannot pass digest validation",async()=>{
 const p=await gate.prepare({bearer:"synthetic",raw});
 const {service,records,args}=await setup({prepare:async()=>({...p,proposedData:{...p.proposedData,pt:"Outro texto"}})});
 await assert.rejects(service.rehearse(args),/INVALID_CONFIRMATION/);assert.equal(records.length,0);
});
