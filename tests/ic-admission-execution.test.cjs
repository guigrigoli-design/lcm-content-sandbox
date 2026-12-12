"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createAdmissionSubmission,createGithubWriter}=require("../tools/content-review/ic-admission-writer.cjs");
const {restrictTransport}=require("../tools/content-review/ic-admission-boundary.cjs");
const {createTransferGate,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const f=require("../tools/admin-center/fixtures.js");
const base="a".repeat(40),tree="b".repeat(40),nextTree="c".repeat(40),commit="d".repeat(40),repo="guigrigoli-design/lcm-content-sandbox",api="https://api.github.com/repos/"+repo;
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const verifySession=async()=>actor,readHead=async()=>base;
const gate=createTransferGate({verifySession,readHead,readSnapshot:async()=>({sha:base,...f})});
const raw=JSON.stringify({baseSha:base,index:0,studentDigest:studentFingerprint(f.data.ic.students[0]),domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:f.assets.members[0]});
async function setup(overrides={}){
 const p=await gate.prepare({bearer:"synthetic",raw}),calls=[],records=[];let reserved=false;
 const journal={reserve:async x=>{if(reserved)return false;reserved=true;records.push(x);return true;},record:async x=>{records.push(x);return true;}};
 const request=async(url,opt)=>{
  const route=url.slice(api.length),body=opt.body?JSON.parse(opt.body):null;calls.push({route,method:opt.method,body});
  let result;
  if(route==="/git/commits/"+base)result={sha:base,tree:{sha:tree}};
  else if(route==="/git/trees")result={sha:nextTree};
  else if(route==="/git/commits")result={sha:commit,tree:{sha:nextTree},parents:[{sha:base}]};
  else if(route==="/git/refs")result={ref:body.ref,object:{sha:commit,type:"commit"}};
  else if(route==="/pulls")result={number:1,draft:true,state:"open",head:{ref:body.head,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:base,repo:{full_name:repo}}};
  else throw Error("unexpected");
  return new Response(JSON.stringify(result));
 };
 const github=createGithubWriter({request,installationToken:"ghs_synthetic_only"});
 return {submit:createAdmissionSubmission({prepare:gate.prepare,verifySession,readHead,journal,github,...overrides}),args:{bearer:"synthetic",raw,approvedDigest:p.digest},p,calls,records};
}
test("admission reserves full history and writes exactly two files in one tree and commit",async()=>{
 const {submit,args,p,calls,records}=await setup(),result=await submit(args);
 assert.equal(result.admissionEffective,false);assert.equal(result.requiresHumanReview,true);assert.equal(calls.length,5);
 assert.deepEqual(records[0].evidence,p.history);assert.equal(records[0].studentDigest,p.history.studentDigest);
 assert.equal(calls[1].body.tree.length,2);assert.deepEqual(calls[1].body.tree.map(x=>x.path),["data_ic.json","data_researchers.json"]);
 for(const x of calls[1].body.tree){assert.deepEqual(JSON.parse(x.content),p.proposedFiles[x.path]);assert.equal(records[0].fileDigests[x.path],createHash("sha256").update(x.content).digest("hex"));}
 assert.equal(calls[2].body.parents[0],base);assert.equal(calls[3].body.ref,"refs/heads/ic-admission/"+p.digest);assert.equal(calls[4].body.draft,true);assert.equal(records.at(-1).state,"completed");
 await assert.rejects(submit(args),/HISTORY_OR_RESERVATION_UNCONFIRMED/);assert.equal(calls.filter(x=>x.method==="POST").length,4);
});
test("history reservation denial prevents every remote mutation",async()=>{
 const {submit,args,calls}=await setup({journal:{reserve:async()=>false,record:async()=>{throw Error("unexpected");}}});
 await assert.rejects(submit(args),/HISTORY_OR_RESERVATION_UNCONFIRMED/);assert.equal(calls.filter(x=>x.method==="POST").length,0);
});
test("wrong approval digest stops before reading repository",async()=>{
 const {submit,args,calls}=await setup();await assert.rejects(submit({...args,approvedDigest:"e".repeat(64)}),/INVALID_APPROVAL/);assert.equal(calls.length,0);
});
test("audit failure prevents mutation and requires reconciliation",async()=>{
 const {submit,args,calls}=await setup({journal:{reserve:async()=>true,record:async x=>x.state==="reconciliation_required_tree"}});
 await assert.rejects(submit(args),/RECONCILIATION_REQUIRED/);assert.equal(calls.filter(x=>x.method==="POST").length,0);
});
test("transport rejects partial, extra, reversed and foreign repository writes",async()=>{
 const calls=[],req=restrictTransport(async(url,opt)=>{calls.push(url);return {};},{allowWrite:true});
 const entry=path=>({path,mode:"100644",type:"blob",content:"{}"}),post=(url,body)=>req(url,{method:"POST",redirect:"error",body:JSON.stringify(body)});
 const a=entry("data_ic.json"),b=entry("data_researchers.json");
 await post(api+"/git/trees",{base_tree:tree,tree:[a,b]});
 for(const entries of [[a],[b],[a,b,entry("data_intro.json")],[b,a],[a,a]])await assert.rejects(post(api+"/git/trees",{base_tree:tree,tree:entries}),/DENIED/);
 await assert.rejects(post(api+"/git/refs",{ref:"refs/heads/main",sha:commit}),/DENIED/);
 await assert.rejects(post("https://api.github.com/repos/guigrigoli-design/lcm-eceme/git/trees",{base_tree:tree,tree:[a,b]}),/DENIED/);
 assert.equal(calls.length,1);
});
