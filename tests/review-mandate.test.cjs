"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {createReviewService}=require("../tools/content-review/review-mandate/server.cjs");
const {repository}=require("../tools/content-review/simulation-scope.cjs");
const uid=n=>String(n).repeat(8)+"-1111-4111-8111-111111111111";
const actor={userId:uid(1),sessionId:uid(2),aal:"aal2"};
const id=uid(3),head="a".repeat(40),binding="b".repeat(64);
const input={id,mandate:uid(4),bearer:"opaque"};
const command={...input,binding,decision:"approve",reasonCode:"verified_content"};
const config={mode:"local-test",repository,verifySession:async()=>actor,readHead:async()=>head};
const content=JSON.stringify([{image:"example.png",title:{pt:"Um",en:"One",es:"Uno"},desc:{pt:"Dois",en:"Two",es:"Dos"}}]);
const view={id,baseSha:head,binding,content,version:1,path:"data_news.json",contentDigest:createHash("sha256").update(content).digest("hex")};
const receipt={id,decisionId:uid(5),decision:"approve",reasonCode:"verified_content"};
function mock({ok=true,lost=false,changed={}}={}){
 const calls=[];
 const client={
  release:discard=>calls.push(discard?"discard":"release"),
  query:async (sql,params)=>{
   calls.push(sql);
   if(sql.includes("as ok from pg_roles"))return {rows:[{ok}]};
   if(sql.includes("lcm_review_queue.assess")){
    assert.deepEqual(params.slice(0,5),[id,input.mandate,actor.userId,actor.sessionId,head]);
    if(params[5]!==null){
     assert.deepEqual(params.slice(5),[binding,"approve","verified_content"]);
     return {rows:[{value:receipt}]};
    }
    return {rows:[{value:{...view,...changed}}]};
   }
   if(sql==="commit"&&lost)throw Error("driver details");
  }
 };
 return {calls,connect:async()=>client};
}
test("03G.6E service is local to the central and has no executor or issuer",()=>{
 for(const other of [{mode:"dev"},{repository:"other"}])assert.throws(()=>createReviewService({...config,...other},mock()),/UNAVAILABLE/);
 assert.deepEqual(Object.keys(createReviewService(config,mock())),["inspect","decide"]);
});
test("03G.6E no identity override or free text reaches the driver",async()=>{
 const pool=mock(),api=createReviewService(config,pool);
 for(const extra of [{userId:uid(6)},{comment:"free text"},{decision:"other"},{reasonCode:"invalid_content"},{binding:null}]){
  await assert.rejects(api.decide({...command,...extra}),/UNAVAILABLE/);
 }
 assert.equal(pool.calls.length,0);
});
test("03G.6E inspection releases locks and returns validated content only",async()=>{
 const pool=mock(),api=createReviewService(config,pool);
 const result=await api.inspect(input);
 assert.deepEqual(result,{id,baseSha:head,path:view.path,version:1,content:JSON.parse(content),binding});
 assert.deepEqual(pool.calls.slice(-2),["rollback","release"]);
});
test("03G.6E stale HEAD, session, login or body abort before write",async()=>{
 for(const option of [{ok:false},{changed:{content:"[]"}},{changed:{binding:"c".repeat(64)}},{session:true},{head:true}]){
  let n=0;
  const server={...config};
  if(option.session)server.verifySession=async()=>++n===1?actor:{...actor,sessionId:uid(7)};
  if(option.head)server.readHead=async()=>++n===1?head:"d".repeat(40);
  const pool=mock(option);
  await assert.rejects(createReviewService(server,pool).decide(command),/^Error: REVIEW_UNAVAILABLE$/);
  assert.deepEqual(pool.calls.slice(-2),["rollback","discard"]);
  assert.equal(pool.calls.filter(s=>s.includes("assess(")).length,option.ok===false?0:1);
 }
});
test("03G.6E successful decision returns a receipt without an execution grant",async()=>{
 const pool=mock();
 assert.deepEqual(await createReviewService(config,pool).decide(command),receipt);
 assert.deepEqual(pool.calls.slice(-2),["commit","release"]);
});
test("03G.6E ambiguous commit is not replayed and the driver error is suppressed",async()=>{
 const pool=mock({lost:true});
 await assert.rejects(createReviewService(config,pool).decide(command),/^Error: REVIEW_COMMIT_UNCONFIRMED$/);
 assert.equal(pool.calls.filter(s=>s==="commit").length,1);
 assert.deepEqual(pool.calls.slice(-2),["commit","discard"]);
});
