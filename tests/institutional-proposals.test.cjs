"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createInstitutionalProposalRehearsal}=require("../tools/content-review/institutional-proposals.cjs");
const {createExpandedReviewGate}=require("../tools/content-review/expanded-gate.cjs"),{studentFingerprint}=require("../tools/content-review/ic-transfer.cjs");
const fixture=require("../tools/admin-center/fixtures.js"),p=require("../tools/content-review/institutional-read-plan.json");
const sha="a".repeat(40),actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const base={repository:p.repository,repositoryId:p.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1"};
const copy=x=>JSON.parse(JSON.stringify(x));
const snapshot=()=>({kind:"institutional-local-migrated-snapshot-v1",...base,sha,...copy(fixture)});
const config={mode:"local-test",verifySession:async()=>actor,readHead:async()=>sha,readSnapshot:async()=>snapshot()};
const setup=extra=>createInstitutionalProposalRehearsal({...config,...extra});
const content=JSON.stringify({...fixture.data.intro,pt:"Texto institucional de ensaio"});
const ed={kind:"institutional-editorial-local-request-v1",...base,baseSha:sha,path:"data_intro.json",content};
const ad={kind:"institutional-admission-local-request-v1",...base,baseSha:sha,index:0,domain_id:2,studentDigest:studentFingerprint(fixture.data.ic.students[0]),role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:fixture.assets.members[0]};
const input=e=>({bearer:"synthetic",raw:JSON.stringify(e)});
test("institutional rehearsal uses distinct proposal identity and digest",async()=>{
 const g=setup(),r=await g.prepareEditorial(input(ed)),s=await createExpandedReviewGate({verifySession:config.verifySession,readHead:config.readHead,readSnapshot:async()=>({sha,...copy(fixture)})}).prepare(input({path:ed.path,baseSha:sha,content}));
 assert.equal(r.kind,"institutional-editorial-local-proposal-v1");assert.equal(r.repository,p.repository);assert.equal(r.repositoryId,p.repositoryId);assert.equal(r.syntheticOnly,true);assert.equal(r.writeEnabled,false);assert.equal(r.deployEnabled,false);
 assert.notEqual(r.digest,s.digest);assert.equal(r.digest,(await g.prepareEditorial(input(ed))).digest);assert.ok(!Object.hasOwn(r,"sessionId"));assert.deepEqual(r.proposedData,s.proposedData);
 const other=setup({verifySession:async()=>({...actor,sessionId:"33333333-3333-4333-8333-333333333333"})});assert.notEqual(r.digest,(await other.prepareEditorial(input(ed))).digest);
});
test("admission preserves student history and atomic pair, no effective admission",async()=>{
 const r=await setup().prepareAdmission(input(ad));
 assert.equal(r.kind,"institutional-admission-local-proposal-v1");assert.equal(r.atomicFilesRequired,true);assert.equal(r.admissionEffective,false);assert.deepEqual(r.history.student,fixture.data.ic.students[0]);assert.equal(r.history.admittedResearcher.domain_id,2);
 assert.deepEqual(r.proposedFiles["data_ic.json"].students,fixture.data.ic.students.slice(1));assert.ok(r.proposedFiles["data_ic.json"].students.every(s=>!Object.hasOwn(s,"domain_id")));assert.deepEqual(r.proposedFiles["data_researchers.json"].slice(0,-1),fixture.data.researchers);
 assert.notEqual(r.digest,(await setup().prepareAdmission(input({...ad,domain_id:3}))).digest);
 for(const domain_id of [null,4,"2"])await assert.rejects(setup().prepareAdmission(input({...ad,domain_id})));
});
test("reject sandbox namespace, pre-migration main, wrong stage, injected options and raw legacy contract",async()=>{
 for(const e of [{...ed,repository:"guigrigoli-design/lcm-content-sandbox"},{...ed,repositoryId:1489289295},{...ed,stage:"production"},{...ed,schema:"legacy"},{...ed,writeEnabled:true},{path:ed.path,baseSha:sha,content}])await assert.rejects(setup().prepareEditorial(input(e)),/INVALID_ENVELOPE/);
 await assert.rejects(setup().prepareEditorial(input({...ed,baseSha:p.revision})),/MIGRATION_REQUIRED/);
 assert.throws(()=>setup({mode:"development"}),/LOCAL_ONLY/);
});
test("reject untrusted snapshot, authorization changes and stale head",async()=>{
 for(const patch of [{kind:"sandbox-admin-snapshot"},{repositoryId:1489289295},{stage:"production"},{schema:"legacy"}])await assert.rejects(setup({readSnapshot:async()=>({...snapshot(),...patch})}).prepareEditorial(input(ed)),/INVALID_BASELINE/);
 let read=0;await assert.rejects(setup({verifySession:async()=>({...actor,aal:"aal1"}),readSnapshot:async()=>{read++;return snapshot();}}).prepareEditorial(input(ed)),/FORBIDDEN/);assert.equal(read,0);
 let n=0;await assert.rejects(setup({verifySession:async()=>++n<=2?actor:{...actor,active:false}}).prepareEditorial(input(ed)),/FORBIDDEN/);
 let h=0;await assert.rejects(setup({readHead:async()=>++h===1?sha:"b".repeat(40)}).prepareEditorial(input(ed)),/STALE_BASE/);
});
test("legacy immutable metadata and student domain restriction still apply",async()=>{
 const publications=copy(fixture.data.publications);publications[0].downloads++;
 await assert.rejects(setup().prepareEditorial(input({...ed,path:"data_publications.json",content:JSON.stringify(publications)})),/IMMUTABLE/);
 const ic=copy(fixture.data.ic);ic.students[0].domain_id=2;
 await assert.rejects(setup().prepareEditorial(input({...ed,path:"data_ic.json",content:JSON.stringify(ic)})),/INVALID/);
});
