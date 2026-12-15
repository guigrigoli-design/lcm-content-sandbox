"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{resolve}=require("node:path"),{createHash}=require("node:crypto");
const plan=require("../docs/03g8a-public-reconciliation.json");
const old=require("./fixtures/site-03g8a/content-safety.cjs"),next=require("../js/content-safety.js");
const assets=require("./fixtures/site-03g8a/public-assets.json"),classification=require("../tools/migration/approved-publications.json");
const {validateTransition,prepareFromLocalGit}=require("../tools/content-review/dev-integration/public-reconciliation.cjs");
const {prepareClassification,migratePublications}=require("../tools/research-structure/legacy-publications.cjs");
const blob=p=>{const b=readFileSync(resolve(__dirname,"..",p));return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");};
const label={pt:"Teste",en:"Test",es:"Prueba"};
const person={name:"Pesquisador sintético",role:label,lattes:"https://lattes.cnpq.br/1234567890123456",photo:"brasao-lcm.png"};
const row=(subarea_id,n)=>({subarea_id,title:"Artigo sintético "+n,authors:"Autor sintético",journal:"Revista sintética",year:"2025",link:"https://example.invalid/"+n,downloads:n});
function fixture(){
 const before={"data_coordinators.json":[],"data_domains.json":next.DOMAIN_IDS.map(id=>({id,title:next.DOMAIN_TITLES[id],description:label,image:"dominio"+id+".png"})),
  "data_emeriti.json":[],"data_events.json":[],"data_ic.json":{coords:[],docs:[],students:[{...person,bio:label,year:"2025",join_date:"2025-01-01"}]},
  "data_intro.json":label,"data_news.json":[{title:label,desc:label,image:"brasao-lcm.png"}],
  "data_publications.json":[row(1,1),row(1,2),row(4,3)],"data_researchers.json":[{...person,domain_id:3}],"data_theses.json":[]};
 const pubs=before["data_publications.json"],converted=migratePublications(pubs,{sourceDigest:prepareClassification(pubs).sourceDigest,assignments:[{index:0,domain_id:2},{index:1,domain_id:1},{index:2,domain_id:3}]}).proposedRows;
 return {before,converted};
}
test("03G.8A exact institutional validator, public allowlist and approved classification remain pinned",()=>{
 assert.equal(blob("tests/fixtures/site-03g8a/content-safety.cjs"),plan.validator.institutional);
 assert.equal(blob("tests/fixtures/site-03g8a/public-assets.json"),plan.source.publicManifestBlob);
 assert.equal(blob("js/content-safety.js"),plan.validator.sandbox);
 assert.equal(blob(plan.approvedClassification.path),plan.approvedClassification.blob);
 assert.equal(assets.length,79);assert.equal(new Set(assets).size,79);
 assert.equal(assets.filter(x=>x.endsWith(".png")).length,56);
 assert.deepEqual(Object.keys(plan.source.textBlobs).sort(),assets.filter(x=>!x.endsWith(".png")).sort());
 assert.equal(classification.sourceCommit,plan.source.commit);assert.equal(classification.sourceRepository,plan.source.repository);
 assert.equal(classification.sourceBlob,plan.approvedClassification.sourceBlob);
 assert.equal(classification.assignments.length,65);assert.equal(new Set(classification.assignments.map(x=>x.index)).size,65);
 assert.deepEqual(Object.fromEntries([1,2,3].map(i=>[i,classification.assignments.filter(x=>x.domain_id===i).length])),{1:24,2:19,3:22});
 assert.equal(classification.requiresIndependentReview,true);
 assert.deepEqual(plan.changes,["data_publications.json","js/content-safety.js"]);
 assert.equal(plan.deployment,"blocked");assert.equal(plan.target.configured,false);
 assert.equal(plan.verification.completeLocalGitAssembly,"pending");
});
test("03G.8A schema transition must be paired; preserve metadata and IC students without domain",()=>{
 const {before,converted}=fixture(),copy=JSON.stringify(before);
 assert.equal(old.validate("publications",before["data_publications.json"]),true);
 assert.equal(next.validate("publications",before["data_publications.json"]),false);
 assert.equal(old.validate("publications",converted),false);assert.equal(next.validate("publications",converted),true);
 const after=validateTransition(before,converted);
 assert.equal(JSON.stringify(before),copy);
 for(const p of Object.keys(before))if(p!=="data_publications.json")assert.deepEqual(after[p],before[p]);
 assert.deepEqual(after["data_publications.json"].map(x=>x.domain_id),[2,1,3]);
 assert(!Object.hasOwn(after["data_ic.json"].students[0],"domain_id"));
});
test("03G.8A fail closed on metadata changes, record order, invalid domains, added student domain or unlisted media",()=>{
 const {before,converted}=fixture();
 for(const candidate of [converted.slice(1),[...converted].reverse(),[{...converted[0],downloads:99},...converted.slice(1)],[{...converted[0],domain_id:4},...converted.slice(1)],[{...converted[0],subarea_id:1},...converted.slice(1)]])
  assert.throws(()=>validateTransition(before,candidate),/PUBLIC_RECONCILIATION_BLOCKED/);
 for(const patch of [{"data_ic.json":{...before["data_ic.json"],students:[{...before["data_ic.json"].students[0],domain_id:1}]}},
  {"data_researchers.json":[{...person,domain_id:4}]},{"data_news.json":[{title:label,desc:label,image:"missing.png"}]},
  {"data_domains.json":before["data_domains.json"].map((x,i)=>i?x:{...x,title:label})},{"data_access.json":[]}])
  assert.throws(()=>validateTransition({...before,...patch},converted),/PUBLIC_RECONCILIATION_BLOCKED/);
});
test("03G.8A public security helpers keep legacy escaping and URL behavior",()=>{
 for(const x of ["javascript:alert(1)","https://user:pass@example.invalid","../x.png","https://evil.invalid/x.png","<svg onload=x>","A<br>B<br onclick=x>C","./brasao-lcm.png?v=1","http://lattes.cnpq.br/1234567890123456","https://images.unsplash.com/x"])
  for(const k of ["escape","intro","localImage","image","link","lattes"])assert.equal(next[k](x),old[k](x),k);
});
test("03G.8A offline assembly rejects hosted mode, wrong marker and relative source before invoking Git",()=>{
 for(const opts of [{mode:"production",configuredMarker:plan.stage,sourceDirectory:__dirname},{mode:"local-test",configuredMarker:"wrong",sourceDirectory:__dirname},{mode:"local-test",configuredMarker:plan.stage,sourceDirectory:"."}])
  assert.throws(()=>prepareFromLocalGit(opts),/PUBLIC_RECONCILIATION_BLOCKED:scope/);
});
