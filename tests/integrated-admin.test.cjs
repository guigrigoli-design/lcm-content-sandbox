"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createCenter}=require("../tools/admin-center/model.cjs"),fixture=require("../tools/admin-center/fixtures.js");
const {createExpandedReviewGate}=require("../tools/content-review/expanded-gate.cjs");
const {createIntentService}=require("../tools/content-review/expanded-intent.cjs");
const expanded=require("../tools/content-review/expanded-writer.cjs"),admission=require("../tools/content-review/ic-admission-writer.cjs");
const {createTransferGate,studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const copy=x=>JSON.parse(JSON.stringify(x)),hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const base="a".repeat(40),baseTree="b".repeat(40),tree="c".repeat(40),commit="d".repeat(40),repo="guigrigoli-design/lcm-content-sandbox",api="https://api.github.com/repos/"+repo;
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
function harness(namespace){
 let head=base,session=actor,ref=null,pr=null,files=[],message="",reservation=null,latest=null,intent=null,manifest=null,failPR=false;
 const calls=[],journal={reserve:async x=>{if(reservation)return false;if(namespace==="expanded-review"&&(!intent||manifest!==x.manifestDigest))return false;reservation=copy(x);latest={...x,seq:0,state:"reserved",treeSha:null,commitSha:null,ref:null,prNumber:null};return true;},record:async x=>{latest={...latest,...copy(x),seq:latest.seq+1};return true;}};
 const intentJournal={reserve:async x=>{if(intent)return false;intent=copy(x);return true;},record:async x=>{manifest=x.manifestDigest;return true;}};
 const blob=content=>createHash("sha1").update("blob "+Buffer.byteLength(content)+"\0").update(content).digest("hex");
 const request=async(url,opt)=>{
  assert.ok(url.startsWith(api+"/"));const route=url.slice(api.length),b=opt.body?JSON.parse(opt.body):null;calls.push({route,method:opt.method});let out;
  if(opt.method==="POST"){
   assert.ok(reservation,"durable reservation precedes mutation");
   if(route==="/git/trees"){files=copy(b.tree);out={sha:tree};}
   else if(route==="/git/commits"){message=b.message;assert.deepEqual(b.parents,[base]);out={sha:commit,tree:{sha:tree},parents:[{sha:base}]};}
   else if(route==="/git/refs"){ref=b.ref;out={ref,object:{sha:commit,type:"commit"}};}
   else if(route==="/pulls"){pr={number:1,state:"open",draft:true,head:{ref:b.head,sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:base,repo:{full_name:repo}}};if(failPR)throw Error("response lost");out=pr;}
   else throw Error("unexpected POST");
  }else if(route==="/git/commits/"+base)out={sha:base,tree:{sha:baseTree}};
  else if(route==="/git/commits/"+commit)out={sha:commit,tree:{sha:tree},parents:[{sha:base}],message};
  else if(route==="/git/ref/heads/main")out={ref:"refs/heads/main",object:{sha:head,type:"commit"}};
  else if(route.startsWith("/git/ref/heads/"+namespace+"/")){if(!ref)return new Response("",{status:404});out={ref,object:{sha:commit,type:"commit"}};}
  else if(route.startsWith("/compare/"))out={status:"ahead",ahead_by:1,behind_by:0,total_commits:1,commits:[{sha:commit}],files:files.map(f=>({filename:f.path,status:"modified",sha:blob(f.content)}))};
  else if(route.startsWith("/contents/")){const path=route.slice(10).split("?")[0],f=files.find(x=>x.path===path);assert.ok(f);out={path,type:"file",encoding:"base64",sha:blob(f.content),size:Buffer.byteLength(f.content),content:Buffer.from(f.content).toString("base64")};}
  else if(route.startsWith("/pulls?"))out=pr?[pr]:[];
  else throw Error("unexpected GET "+route);
  return new Response(JSON.stringify(out));
 };
 const verifySession=async()=>session,readHead=async()=>head,readSnapshot=async()=>({sha:base,...copy(fixture)});
 return {calls,journal,intentJournal,request,verifySession,readHead,readSnapshot,readJournal:async()=>copy(latest),files:()=>copy(files),reservation:()=>copy(reservation),losePR:()=>{failPR=true;},drift:()=>{head="e".repeat(40);},revoke:()=>{session={...actor,active:false};}};
}
const bearer="synthetic",rawFor=(path,value)=>JSON.stringify({path,baseSha:base,content:JSON.stringify(value)});
async function editorial(h){
 const gate=createExpandedReviewGate(h),center=createCenter(copy(fixture)),texts=center.readIntro();center.applyIntro({...texts,pt:"Texto integrado de teste"});
 const raw=rawFor("data_intro.json",center.snapshot().intro),p=await gate.prepare({bearer,raw});
 const m=await createIntentService({...h,prepare:gate.prepare,journal:h.intentJournal}).rehearse({bearer,raw,confirmedDigest:p.digest});
 const submit=expanded.createExpandedSubmission({...h,prepare:gate.prepare,github:expanded.createGithubWriter({request:h.request,installationToken:"ghs_synthetic_only"})});
 const rec=require("../tools/content-review/expanded-reconciliation.cjs");
 const reconcile=rec.createReconciliation({...h,github:rec.createReadOnlyInspector({request:h.request,token:"synthetic"})});
 return {p,submit,args:{bearer,raw,approvedDigest:p.digest,confirmedManifestDigest:hash(m)},reconcile};
}
async function transfer(h){
 const gate=createTransferGate(h),raw=JSON.stringify({baseSha:base,index:0,studentDigest:studentFingerprint(fixture.data.ic.students[0]),domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[0]});
 const p=await gate.prepare({bearer,raw}),submit=admission.createAdmissionSubmission({...h,prepare:gate.prepare,github:admission.createGithubWriter({request:h.request,installationToken:"ghs_synthetic_only"})});
 const rec=require("../tools/content-review/ic-admission-reconciliation.cjs");
 return {p,submit,args:{bearer,raw,approvedDigest:p.digest},reconcile:rec.createReconciliation({...h,github:rec.createReadOnlyInspector({request:h.request,token:"synthetic"})})};
}
async function refer(module,h,reconcile,digest){
 const records=[],service=require(module).createHumanDecisionService({...h,reconcile,recordDecision:async x=>{records.push(x);return true;}});
 const e=await service.preview({bearer,digest}),d=await service.decide({bearer,digest,decisionId:"33333333-3333-4333-8333-333333333333",decision:"refer_for_review",reasonCode:"verified_draft",approvedEvidenceHash:e.evidenceHash});
 assert.equal(d.mayRetry,false);assert.equal(records.length,1);
}
test("integrated editorial: model to gate, rehearsal, executor, observer and human referral",async()=>{
 const h=harness("expanded-review"),{p,submit,args,reconcile}=await editorial(h);
 const d=await submit(args);assert.equal(d.requiresHumanReview,true);
 assert.equal((await reconcile({bearer,digest:p.digest})).status,"MATCHING_DRAFT_PR");
 await refer("../tools/content-review/expanded-human-decisions.cjs",h,reconcile,p.digest);
 assert.equal(h.files().length,1);assert.equal(h.calls.filter(c=>c.method==="POST").length,4);
});
test("integrated admission: history before joint draft, observer and human referral",async()=>{
 const h=harness("ic-admission"),{p,submit,args,reconcile}=await transfer(h);
 const d=await submit(args);assert.equal(d.admissionEffective,false);
 assert.deepEqual(h.reservation().evidence,p.history);
 assert.equal(h.files().length,2);assert.equal((await reconcile({bearer,digest:p.digest})).status,"MATCHING_DRAFT_PR");
 await refer("../tools/content-review/ic-admission-human-decisions.cjs",h,reconcile,p.digest);
 assert.equal(h.calls.filter(c=>c.method==="POST").length,4);
});
test("integrated lost PR response: observable draft, no retry",async()=>{
 const h=harness("ic-admission"),{p,submit,args,reconcile}=await transfer(h);h.losePR();
 await assert.rejects(submit(args),/RECONCILIATION_REQUIRED/);
 const report=await reconcile({bearer,digest:p.digest});assert.equal(report.status,"MATCHING_DRAFT_PR");assert.equal(report.mayRetry,false);
 await assert.rejects(submit(args),/HISTORY_OR_RESERVATION_UNCONFIRMED/);assert.equal(h.calls.filter(c=>c.method==="POST").length,4);
});
test("integrated stale base and revoked session block mutations",async()=>{
 for(const action of ["drift","revoke"]){const h=harness("expanded-review"),{submit,args}=await editorial(h);h[action]();await assert.rejects(submit(args),/STALE_BASE|FORBIDDEN/);assert.equal(h.calls.filter(c=>c.method==="POST").length,0);}
});
test("approved migration plan has exact index coverage and domain counts",()=>{
 const p=require("../tools/migration/approved-publications.json");
 assert.equal(p.assignments.length,65);assert.deepEqual(p.assignments.map(x=>x.index),Array.from({length:65},(_,i)=>i));assert.deepEqual([1,2,3].map(d=>p.assignments.filter(x=>x.domain_id===d).length),[24,19,22]);
 assert.throws(()=>require("../tools/migration/prepare-approved.cjs").candidate(Buffer.from("[]")),/SOURCE_BLOB_MISMATCH/);
});
