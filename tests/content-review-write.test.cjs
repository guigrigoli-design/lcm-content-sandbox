"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createGithubWriter,createSubmission}=require("../tools/content-review/writer.cjs");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const news=require("../data_news.json"),assets=require("../scripts/public-assets.json"),baseSha="a".repeat(40),baseTree="b".repeat(40),tree="c".repeat(40),commit="d".repeat(40),repo="guigrigoli-design/lcm-content-sandbox";
const a={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const rows=JSON.parse(JSON.stringify(news));rows[0].title.pt="Synthetic approved content";
const raw=JSON.stringify({path:"data_news.json",baseSha,content:JSON.stringify(rows)});
async function fixture({change,auth,head,recordFail,reserveFail}={}){
 const verifySession=auth|| (async()=>a),readHead=head|| (async()=>baseSha);
 const gate=createReviewGate({verifySession:async()=>a,readSnapshot:async()=>({sha:baseSha,rows:news,assets})});
 const plan=await gate.prepare({bearer:"synthetic",raw}),digest=plan.digest,branch="content-review/"+digest,calls=[],records=[],reserved=new Set();
 const journal={reserve:async x=>{if(reserveFail||reserved.has(x.digest))return false;reserved.add(x.digest);records.push({state:"reserved",...x});return true;},record:async x=>{records.push(x);return !recordFail||!recordFail(x);}};
 const reply=(x)=>new Response(JSON.stringify(x),{status:200});
 const github=createGithubWriter({installationToken:"ghs_SYNTHETIC_TEST_ONLY",request:async(url,opt)=>{
  assert.ok(url.startsWith("https://api.github.com/repos/"+repo+"/"));assert.equal(opt.redirect,"error");const path=url.split("/repos/"+repo)[1],body=opt.body?JSON.parse(opt.body):null;calls.push({method:opt.method,path,body});
  if(change){const override=await change({path,body,calls,plan});if(override)return override;}
  if(path==="/git/commits/"+baseSha)return reply({sha:baseSha,tree:{sha:baseTree}});
  if(path==="/git/trees")return reply({sha:tree});
  if(path==="/git/commits")return reply({sha:commit,tree:{sha:tree},parents:[{sha:baseSha}]});
  if(path==="/git/refs")return reply({ref:"refs/heads/"+branch,object:{sha:commit,type:"commit"}});
  if(path==="/pulls")return reply({number:1,draft:true,state:"open",head:{ref:branch,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:baseSha,repo:{full_name:repo}}});
  throw Error("Unexpected route");
 }});
 const submit=createSubmission({prepare:gate.prepare,verifySession,readHead,journal,github});
 return {submit,plan,calls,records,digest,branch,run:(approvedDigest=digest)=>submit({bearer:"synthetic",raw,approvedDigest})};
}
test("approved digest creates one tree, commit, unique ref and draft PR in that order",async()=>{const f=await fixture(),out=await f.run();assert.equal(out.kind,"draft-pr-created");assert.equal(out.branch,f.branch);assert.equal(out.prNumber,1);assert.deepEqual(f.calls.map(x=>[x.method,x.path]),[["GET","/git/commits/"+baseSha],["POST","/git/trees"],["POST","/git/commits"],["POST","/git/refs"],["POST","/pulls"]]);assert.deepEqual(f.calls[1].body,{base_tree:baseTree,tree:[{path:"data_news.json",mode:"100644",type:"blob",content:f.plan.content}]});assert.deepEqual(f.calls[2].body.parents,[baseSha]);assert.equal(f.calls[3].body.ref,"refs/heads/"+f.branch);assert.equal(f.calls[4].body.draft,true);assert.equal(f.calls[4].body.base,"main");assert.equal(f.records.at(-1).state,"completed");assert.ok(!JSON.stringify(out).includes("synthetic"));});
test("approval mismatch rejects before any GitHub call",async()=>{const f=await fixture();await assert.rejects(f.run("0".repeat(64)),e=>e.code==="INVALID_APPROVAL");assert.equal(f.calls.length,0);});
test("denied or changed session does not write",async()=>{for(const bad of [{...a,aal:"aal1"},{...a,sessionValid:false},null]){const f=await fixture({auth:async()=>bad});await assert.rejects(f.run(),e=>e.code==="FORBIDDEN");assert.equal(f.calls.length,0);}let n=0;const f=await fixture({auth:async()=>++n===1?a:{...a,sessionId:"33333333-3333-4333-8333-333333333333"}});await assert.rejects(f.run(),e=>e.code==="FORBIDDEN");assert.equal(f.calls.length,0);});
test("stale main or failed journal reservation stops before any POST",async()=>{const f=await fixture({head:async()=>"e".repeat(40)});await assert.rejects(f.run(),e=>e.code==="STALE_BASE");assert.equal(f.calls.length,0);const g=await fixture({reserveFail:true});await assert.rejects(g.run(),e=>e.code==="DUPLICATE_OR_PENDING");assert.equal(g.calls.filter(x=>x.method==="POST").length,0);});
test("repeat submission never creates a second commit or PR",async()=>{const f=await fixture();await f.run();await assert.rejects(f.run(),e=>e.code==="DUPLICATE_OR_PENDING");assert.equal(f.calls.filter(x=>x.method==="POST").length,4);});
test("ambiguous GitHub write marks reconciliation and never retries",async()=>{const f=await fixture({change:async({path})=>{if(path==="/git/refs")throw Error("network uncertainty");}});await assert.rejects(f.run(),e=>e.code==="RECONCILIATION_REQUIRED");assert.equal(f.records.at(-1).state,"reconciliation_required_ref");assert.equal(f.records.at(-1).commitSha,commit);assert.ok(!f.calls.some(x=>x.path==="/pulls"));await assert.rejects(f.run(),e=>e.code==="DUPLICATE_OR_PENDING");});
test("journal failure before an effect prevents that effect",async()=>{const f=await fixture({recordFail:r=>r.state==="before_commit"});await assert.rejects(f.run(),e=>e.code==="RECONCILIATION_REQUIRED");assert.equal(f.calls.filter(x=>x.method==="POST").length,1);assert.equal(f.records.at(-1).state,"reconciliation_required_commit");});
test("main movement before ref prevents branch creation",async()=>{let n=0;const f=await fixture({head:async()=>++n<=4?baseSha:"e".repeat(40)});await assert.rejects(f.run(),e=>e.code==="RECONCILIATION_REQUIRED");assert.ok(!f.calls.some(x=>x.path==="/git/refs"));});
test("unexpected non-draft PR response requires reconciliation",async()=>{const f=await fixture({change:async({path})=>path==="/pulls"?new Response(JSON.stringify({number:1,draft:false}),{status:200}):null});await assert.rejects(f.run(),e=>e.code==="RECONCILIATION_REQUIRED");assert.equal(f.records.at(-1).state,"reconciliation_required_pr");});
test("writer rejects arbitrary files, tampered plans and non-installation credentials",async()=>{const f=await fixture();let calls=0;const w=createGithubWriter({installationToken:"ghs_SYNTHETIC_TEST_ONLY",request:async()=>{calls++;throw Error("unexpected");}});for(const p of [{...f.plan,path:"AGENTS.md"},{...f.plan,baseBranch:"dev"},{...f.plan,content:"[]"}])await assert.rejects(w.createTree(p,baseTree));assert.equal(calls,0);assert.throws(()=>createGithubWriter({installationToken:"not-installation",request:()=>{}}));});
