"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createReconciliation,createReadOnlyInspector}=require("../tools/content-review/reconciliation.cjs");
const base="a".repeat(40),commit="b".repeat(40),tree="c".repeat(40),path="data_news.json",content='[{"synthetic":true}]',blob=createHash("sha1").update("blob "+Buffer.byteLength(content)+"\0").update(content).digest("hex"),digest=createHash("sha256").update(JSON.stringify({path,baseSha:base,content})).digest("hex"),branch="content-review/"+digest,repo="guigrigoli-design/lcm-content-sandbox";
const actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const row={digest,path,baseSha:base,branch,state:"reconciliation_required_pr",seq:8,treeSha:tree,commitSha:commit,ref:"refs/heads/"+branch};
const pr={number:42,state:"open",draft:true,head:{ref:branch,sha:commit,repo:{full_name:repo}},base:{ref:"main",repo:{full_name:repo}}};
function fixture({journal=row,auth=async()=>actor,overrides={}}={}){
 let reads=0;const calls=[];
 const routes={
 ["/git/ref/heads/"+branch]:{ref:"refs/heads/"+branch,object:{sha:commit,type:"commit"}},
 "/git/ref/heads/main":{ref:"refs/heads/main",object:{sha:base,type:"commit"}},
 ["/git/commits/"+commit]:{sha:commit,tree:{sha:tree},parents:[{sha:base}],message:"LCM content review "+digest},
 ["/compare/"+base+"..."+commit]:{status:"ahead",ahead_by:1,behind_by:0,total_commits:1,commits:[{sha:commit}],files:[{filename:path,status:"modified",sha:blob}]},
 ["/contents/"+path+"?ref="+commit]:{type:"file",path,encoding:"base64",content:Buffer.from(content).toString("base64"),size:Buffer.byteLength(content),sha:blob},
 ["/pulls?state=all&per_page=100&head="+encodeURIComponent("guigrigoli-design:"+branch)]:[pr],
 ...overrides};
 const github=createReadOnlyInspector({token:"synthetic_read_only",request:async(url,opt)=>{assert.equal(opt.method,"GET");assert.equal(opt.redirect,"error");assert.ok(url.startsWith("https://api.github.com/repos/"+repo));const route=url.slice(("https://api.github.com/repos/"+repo).length);calls.push(route);if(!(route in routes))throw Error("unexpected route");const v=routes[route];return new Response(v===null?"":JSON.stringify(v),{status:v===null?404:200});}});
 const inspect=createReconciliation({verifySession:auth,readJournal:async()=>{reads++;return typeof journal==="function"?journal(reads):journal;},github});
 return {run:()=>inspect({bearer:"synthetic",digest}),calls};
}
const refRoute="/git/ref/heads/"+branch,pullRoute="/pulls?state=all&per_page=100&head="+encodeURIComponent("guigrigoli-design:"+branch),compareRoute="/compare/"+base+"..."+commit;
test("matches draft only after verifying commit, diff, content and journal",async()=>{const f=fixture(),r=await f.run();assert.equal(r.status,"MATCHING_DRAFT_PR");assert.equal(r.prNumber,42);assert.equal(r.mayRetry,false);assert.equal(f.calls.length,6);assert.ok(!JSON.stringify(r).includes("synthetic"));});
test("missing ref is not proof of absence and cannot authorize retry",async()=>{const r=await fixture({journal:{...row,ref:null},overrides:{[refRoute]:null,[pullRoute]:[]}}).run();assert.equal(r.status,"NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT");assert.equal(r.mayRetry,false);});
test("conflicting ref, unexpected extra files, wrong blob and ambiguous PRs fail closed",async()=>{
 assert.equal((await fixture({overrides:{[refRoute]:{ref:"refs/heads/"+branch,object:{sha:"d".repeat(40),type:"commit"}}}}).run()).status,"CONFLICTING_REF");
 assert.equal((await fixture({overrides:{[compareRoute]:{status:"ahead",ahead_by:1,behind_by:0,total_commits:1,commits:[{sha:commit}],files:[{filename:path,status:"modified",sha:blob},{filename:"index.html",status:"modified"}]}}}).run()).status,"UNCONFIRMED");
 assert.equal((await fixture({overrides:{["/contents/"+path+"?ref="+commit]:{type:"file",path,encoding:"base64",content:"YQ==",size:1,sha:blob}}}).run()).status,"UNCONFIRMED");
 assert.equal((await fixture({overrides:{[pullRoute]:[pr,{...pr,number:43}]}}).run()).status,"AMBIGUOUS_PRS");
});
test("detects closed PR, moved main and concurrent journal change",async()=>{
 const r=await fixture({overrides:{[pullRoute]:[{...pr,state:"closed"}],"/git/ref/heads/main":{ref:"refs/heads/main",object:{sha:"d".repeat(40),type:"commit"}}}}).run();assert.equal(r.status,"PR_CHANGED_REQUIRES_REVIEW");assert.equal(r.baseDrift,true);
 assert.equal((await fixture({journal:n=>({...row,seq:row.seq+n})}).run()).status,"JOURNAL_CHANGED");
});
test("rejects unauthorized and revoked sessions",async()=>{const f=fixture({auth:async()=>null});await assert.rejects(f.run(),{message:"FORBIDDEN"});assert.equal(f.calls.length,0);let n=0;await assert.rejects(fixture({auth:async()=>++n===1?actor:null}).run(),{message:"FORBIDDEN"});});

test("journal reader parameterizes digest and excludes identity",async()=>{
 const {createJournalReader}=require("../tools/content-review/journal-reader.cjs");
 const calls=[],read=createJournalReader({query:async(sql,params)=>{calls.push({sql,params});return {rows:[{...row,prNumber:"42",actorId:"not returned",sessionId:"not returned"}]};}});
 const r=await read(digest);assert.equal(r.prNumber,42);assert.equal(r.actorId,undefined);assert.equal(r.sessionId,undefined);assert.deepEqual(calls[0].params,[digest]);assert.ok(calls[0].sql.includes("$1"));assert.ok(!calls[0].sql.includes("actor_id"));
 await assert.rejects(read("invalid"));assert.equal(calls.length,1);
 const empty=createJournalReader({query:async()=>({rows:[]})});assert.equal(await empty(digest),null);
 const invalid=createJournalReader({query:async()=>({rows:[{...row,prNumber:"99999999999999999999"}]})});await assert.rejects(invalid(digest));
});
