"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createInstitutionalLocalHttp}=require("../tools/content-review/institutional-local-http.cjs");
const {create}=require("../tools/admin-center/institutional-local-client.js");
const fixture=require("../tools/admin-center/fixtures.js"),p=require("../tools/content-review/institutional-read-plan.json");
const origin="http://127.0.0.1:4191",sha="a".repeat(40),bearer="synthetic.fixture.token";
const actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
function setup(){
 let active=true;const calls=[];
 const config={mode:"local-test",origin,verifySession:async t=>t===bearer?{...actor,active}:null,readHead:async()=>sha,readSnapshot:async()=>({kind:"institutional-local-migrated-snapshot-v1",repository:p.repository,repositoryId:p.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(fixture)})};
 const handler=createInstitutionalLocalHttp(config);
 const request=async(url,opt)=>{calls.push(url);return handler(new Request(origin+url,{...opt,headers:{...opt.headers,origin}}));};
 return {handler,request,config,calls,revoke:()=>{active=false;},client:create({mode:"local-test",request,getToken:async()=>bearer})};
}
test("local HTTP load and editorial proposal preserve baseline and reject remote operations",async()=>{
 const s=setup(),r=await s.client.load();r.center.applyIntro({...r.center.readIntro(),pt:"Texto institucional de ensaio"});
 const out=await s.client.prepareEditorial();assert.equal(out.kind,"institutional-editorial-local-proposal-v1");assert.equal(out.writeEnabled,false);assert.deepEqual(s.calls,["/api/admin/snapshot","/api/admin/prepare"]);
 assert.equal(typeof s.client.submit,"undefined");assert.equal(typeof s.client.rehearse,"undefined");
 for(const path of ["submit","admission/submit","rehearse","reconcile","decision/record"]){const r=await s.request("/api/admin/"+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+bearer},body:"{}"});assert.equal(r.status,404);}
 s.revoke();await assert.rejects(s.client.prepareEditorial(),/FORBIDDEN/);assert.equal(s.client.current(),null);
});
test("admission through HTTP is joint proposal only",async()=>{
 const s=setup();await s.client.load();const before=s.client.current().center.snapshot();
 const r=await s.client.prepareAdmission({index:0,domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[0]});
 assert.equal(r.admissionEffective,false);assert.equal(r.atomicFilesRequired,true);assert.equal(r.history.admittedResearcher.domain_id,2);assert.deepEqual(s.client.current().center.snapshot(),before);
});
test("hosted origins rejected and late snapshot cannot restore session",async()=>{
 const s=setup();for(const origin of ["https://cienciasmilitares.org","http://localhost:4191"])assert.throws(()=>createInstitutionalLocalHttp({...s.config,origin}),/LOCAL_ONLY/);
 let release,entered;const wait=new Promise(r=>release=r),start=new Promise(r=>entered=r);
 const c=create({mode:"local-test",getToken:async()=>bearer,request:async(...a)=>{const response=await s.request(...a);entered();await wait;return response;}});
 const load=c.load();await start;c.reset();release();await assert.rejects(load,/SESSION_CHANGED/);assert.equal(c.current(),null);
});
