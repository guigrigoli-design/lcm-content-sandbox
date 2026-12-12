"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createExpandedReviewGate,PATHS}=require("../tools/content-review/expanded-gate.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const {createCenter}=require("../tools/admin-center/model.cjs");
const sha="a".repeat(40),actor={role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"};
const copy=x=>JSON.parse(JSON.stringify(x));
const setup=(overrides={})=>createExpandedReviewGate({verifySession:async()=>actor,readHead:async()=>sha,readSnapshot:async()=>({sha,...copy(fixture)}),...overrides});
const raw=(path,value,baseSha=sha)=>JSON.stringify({path,baseSha,content:JSON.stringify(value)});
const call=(g,path,value)=>g.prepare({bearer:"synthetic",raw:raw(path,value)});
const edits={
 intro:x=>({...x,pt:"Texto institucional revisto"}),
 news:x=>{x[0].title.pt="Notícia revisada";return x;},
 events:x=>{x[0].active=false;return x;},
 domains_info:x=>{x[0].description.pt="Descrição revisada";return x;},
 researchers:x=>{x[0].domain_id=3;return x;},
 coordinators:x=>{x[0].name="Coordenador revisado";return x;},
 emeriti:x=>{x[0].name="Emérito revisado";return x;},
 publications:x=>{x[0].title="Publicação revisada";return x;},
 theses:x=>{x[0].title="Tese revisada";return x;},
 ic:x=>{x.students[0].name="Aluno revisado";return x;}
};
for(const [path,bucket] of Object.entries(PATHS))test("expanded review validates "+path,async()=>{
 const g=setup(),value=edits[bucket](copy(fixture.data[bucket])),p=await call(g,path,value);
 assert.equal(p.kind,"expanded-review-candidate-v1");assert.equal(p.writeEnabled,false);assert.equal(p.requiresHumanReview,true);
 assert.equal(p.path,path);assert.equal(p.actorId,actor.userId);assert.match(p.digest,/^[a-f0-9]{64}$/);
 assert.deepEqual(p.proposedData,value);assert.equal(Object.hasOwn(p,"content"),false);
 assert.equal((await call(g,path,value)).digest,p.digest);
});
test("authorization rejects before snapshot and checks session again",async()=>{
 for(const patch of [{role:"viewer"},{aal:"aal1"},{active:false},{sessionValid:false}]){
  const g=setup({verifySession:async()=>({...actor,...patch}),readSnapshot:async()=>{throw Error("must not read");}});
  await assert.rejects(call(g,"data_intro.json",edits.intro(copy(fixture.data.intro))),/FORBIDDEN/);
 }
 let n=0;const g=setup({verifySession:async()=>++n===1?actor:{...actor,sessionId:"33333333-3333-4333-8333-333333333333"}});
 await assert.rejects(call(g,"data_intro.json",edits.intro(copy(fixture.data.intro))),/FORBIDDEN/);
});
test("stale head before or after validation fails closed",async()=>{
 for(const heads of [["b".repeat(40)],[sha,"b".repeat(40)]]){
  const g=setup({readHead:async()=>heads.shift()});
  await assert.rejects(call(g,"data_intro.json",edits.intro(copy(fixture.data.intro))),/STALE_BASE/);
 }
});
test("immutable fields and unsafe changes cannot bypass catalog constraints",async()=>{
 const cases=[
 ["data_publications.json","publications",x=>{x[0].downloads++;return x;}],
 ["data_coordinators.json","coordinators",x=>{x[0].order+=100;return x;}],
 ["data_events.json","events",x=>{x[0].id+=100;return x;}],
 ["data_domains.json","domains_info",x=>{x.reverse();return x;}],
 ["data_researchers.json","researchers",x=>{x[0].photo="unknown.png";return x;}],
 ["data_ic.json","ic",x=>{x.students[0].domain_id=2;return x;}],
 ["data_ic.json","ic",x=>{x.students[0].join_date="2026-02-30";return x;}],
 ["data_news.json","news",x=>{x[0].image="unknown.png";return x;}],
 ["data_publications.json","publications",x=>x.slice(1)]
 ];
 for(const [path,bucket,edit] of cases)await assert.rejects(call(setup(),path,edit(copy(fixture.data[bucket]))),/INVALID|IMMUTABLE|DELETE/);
});
test("strict envelope and no-op rejected; snapshots are not client supplied",async()=>{
 const g=setup();
 for(const path of ["../data_news.json","package.json","__proto__"])await assert.rejects(call(g,path,fixture.data.news),/INVALID_ENVELOPE/);
 await assert.rejects(call(g,"data_intro.json",fixture.data.intro),/NO_CHANGES/);
 await assert.rejects(g.prepare({bearer:"synthetic",raw:JSON.stringify({path:"data_intro.json",baseSha:sha,content:"{}",role:"administrator"})}),/INVALID_ENVELOPE/);
 assert.throws(()=>createExpandedReviewGate({verifySession:async()=>actor}),/Trusted adapters/);
});
test("appended records must carry system-generated metadata",async()=>{
 const g=setup(),center=createCenter(copy(fixture)),p=fixture.data.publications[0],{downloads,...input}=p;
 center.append("publications",{...input,title:"Nova publicação"});
 const rows=center.snapshot().publications;
 assert.equal((await call(g,"data_publications.json",rows)).proposedData.at(-1).downloads,0);
 rows.at(-1).downloads=1;await assert.rejects(call(g,"data_publications.json",rows),/IMMUTABLE/);
});
