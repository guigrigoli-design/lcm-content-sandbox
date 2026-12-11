"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {assemble}=require("../tools/migration/prepare-migration-package.cjs"),{prepareClassification,migratePublications}=require("../tools/research-structure/legacy-publications.cjs"),plan=require("../tools/migration/approved-publications.json"),fixture=require("../tools/admin-center/fixtures.js");
const root=path.resolve(__dirname,"..");
const safety=fs.readFileSync(path.join(root,"js/content-safety.js")),renderer=fs.readFileSync(path.join(root,"tools/migration/public-renderers/view_publications.js"));
function setup(){
 const {domain_id,...row}=fixture.data.publications[0],rows=Array.from({length:65},(_,i)=>({subarea_id:i%4+1,...row,title:"Publicação sintética "+i,downloads:i}));
 const raw=Buffer.from(JSON.stringify(rows)),migrated=migratePublications(rows,{sourceDigest:prepareClassification(rows).sourceDigest,assignments:plan.assignments});return {raw,migrated,safety,renderer};
}
test("three files form the migration package preserving all publication metadata",()=>{
 const d=setup(),r=assemble(d);assert.deepEqual([...r.keys()],["data_publications.json","js/content-safety.js","js/modules/view_publications.js"]);
 const rows=JSON.parse(r.get("data_publications.json"));assert.equal(rows.length,65);assert.deepEqual(rows,d.migrated.proposedRows);
 assert.ok(rows.every((v,i)=>!Object.hasOwn(v,"subarea_id")&&v.downloads===i));assert.deepEqual(r.get("js/content-safety.js"),safety);assert.deepEqual(r.get("js/modules/view_publications.js"),renderer);
});
test("reject modified candidate source, classification or historical metadata",()=>{
 for(const k of ["renderer","safety"])assert.throws(()=>assemble({...setup(),[k]:Buffer.from("changed")}),/BLOB_MISMATCH/);
 for(const change of [r=>r.proposedRows[0].downloads++,r=>r.proposedRows[0].domain_id=4,r=>r.proposedRows.pop(),r=>r.domainCounts[1]++]){const d=setup();change(d.migrated);assert.throws(()=>assemble(d));}
});
