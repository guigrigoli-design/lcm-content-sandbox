"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createExpandedSubmission,createGithubWriter}=require("../tools/content-review/expanded-writer.cjs");
const {createExpandedReviewGate,PATHS}=require("../tools/content-review/expanded-gate.cjs");
const {createIntentService}=require("../tools/content-review/expanded-intent.cjs");
const {restrictTransport}=require("../tools/content-review/expanded-boundary.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const sha="a".repeat(40),tree="b".repeat(40),newTree="c".repeat(40),commit="d".repeat(40);
const repo="guigrigoli-design/lcm-content-sandbox",api="https://api.github.com/repos/"+repo;
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const verifySession=async()=>actor,readHead=async()=>sha;
const gate=createExpandedReviewGate({verifySession,readHead,readSnapshot:async()=>({sha,...fixture})});
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
async function setup(overrides={}){
 const raw=JSON.stringify({path:"data_intro.json",baseSha:sha,content:JSON.stringify({...fixture.data.intro,pt:"Texto revisado"})});
 const p=await gate.prepare({bearer:"synthetic",raw}),rehearsals=[],records=[],calls=[];
 const intent=createIntentService({prepare:gate.prepare,verifySession,readHead,journal:{reserve:async()=>true,record:async x=>{rehearsals.push(x);return true;}}});
 const m=await intent.rehearse({bearer:"synthetic",raw,confirmedDigest:p.digest}),manifestDigest=hash(m);
 const args={bearer:"synthetic",raw,approvedDigest:p.digest,confirmedManifestDigest:manifestDigest};
 let reserved=false;
 const journal={reserve:async x=>{if(reserved||x.manifestDigest!==rehearsals[0].manifestDigest)return false;reserved=true;records.push(x);return true;},record:async x=>{records.push(x);return true;}};
 const request=async(url,opt)=>{
  const route=url.slice(api.length),body=opt.body?JSON.parse(opt.body):null;calls.push({route,method:opt.method,body});
  let result;
  if(route==="/git/commits/"+sha)result={sha,tree:{sha:tree}};
  else if(route==="/git/trees")result={sha:newTree};
  else if(route==="/git/commits")result={sha:commit,tree:{sha:newTree},parents:[{sha}]};
  else if(route==="/git/refs")result={ref:body.ref,object:{sha:commit,type:"commit"}};
  else if(route==="/pulls")result={number:1,draft:true,state:"open",head:{ref:body.head,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha,repo:{full_name:repo}}};
  else throw Error("unexpected request");
  return new Response(JSON.stringify(result));
 };
 const github=createGithubWriter({request,installationToken:"ghs_synthetic_only"});
 return {submit:createExpandedSubmission({prepare:gate.prepare,verifySession,readHead,journal,github,...overrides}),args,records,calls};
}
test("expanded execution uses five simulated calls, exact single file and draft only",async()=>{
 const {submit,args,records,calls}=await setup(),p=await submit(args);
 assert.equal(p.kind,"expanded-draft-pr-created");assert.equal(p.prNumber,1);
 assert.equal(calls.length,5);assert.equal(calls[1].body.tree.length,1);assert.equal(calls[1].body.tree[0].path,"data_intro.json");assert.equal(calls[4].body.draft,true);
 assert.equal(calls[3].body.ref,"refs/heads/expanded-review/"+args.approvedDigest);assert.equal(records.at(-1).state,"completed");
 assert.equal(records.length,10);
 await assert.rejects(submit(args),/REHEARSAL_MISSING_OR_DUPLICATE/);
 assert.equal(calls.filter(c=>c.method==="POST").length,4);
});
test("incorrect manifest does not cause any transport or audit call",async()=>{
 const {submit,args,records,calls}=await setup();await assert.rejects(submit({...args,confirmedManifestDigest:"e".repeat(64)}),/INVALID_MANIFEST/);
 assert.equal(calls.length,0);assert.equal(records.length,0);
});
test("missing rehearsal blocks all mutation",async()=>{
 const {submit,args,calls}=await setup({journal:{reserve:async()=>false,record:async()=>{throw Error("unexpected");}}});
 await assert.rejects(submit(args),/REHEARSAL_MISSING_OR_DUPLICATE/);assert.equal(calls.filter(c=>c.method==="POST").length,0);
});
test("audit failure before first mutation prevents transport",async()=>{
 const {submit,args,calls}=await setup({journal:{reserve:async()=>true,record:async x=>x.state==="reconciliation_required_tree"}});
 await assert.rejects(submit(args),/RECONCILIATION_REQUIRED/);assert.equal(calls.filter(c=>c.method==="POST").length,0);
});
test("expanded boundary allows only approved files and isolated draft namespace",async()=>{
 const calls=[],request=restrictTransport(async(url,opt)=>{calls.push({url,opt});return {};},{allowWrite:true});
 const post=(url,body)=>request(url,{method:"POST",redirect:"error",body:JSON.stringify(body)});
 for(const path of Object.keys(PATHS))await post(api+"/git/trees",{base_tree:tree,tree:[{path,mode:"100644",type:"blob",content:"{}"}]});
 assert.equal(calls.length,10);
 for(const path of ["package.json",".github/workflows/sandbox.yml","../data_intro.json"])await assert.rejects(post(api+"/git/trees",{base_tree:tree,tree:[{path,mode:"100644",type:"blob",content:"{}"}]}),/DENIED/);
 await assert.rejects(post(api+"/git/refs",{ref:"refs/heads/main",sha:commit}),/DENIED/);
 await assert.rejects(post(api+"/pulls",{head:"expanded-review/"+"a".repeat(64),base:"main",draft:false,maintainer_can_modify:false}),/DENIED/);
 await assert.rejects(post("https://api.github.com/repos/guigrigoli-design/lcm-eceme/git/trees",{}),/DENIED/);
 await assert.rejects(post("https://api.github.com/app/installations/1/access_tokens",{}),/DENIED/);
});
