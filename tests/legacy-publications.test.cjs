"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),safety=require("../js/content-safety.js");
const {prepareClassification,migratePublications}=require("../tools/research-structure/legacy-publications.cjs");
const row=(subarea_id,n)=>({subarea_id,title:"Artigo fictício "+n,authors:"Autor sintético",journal:"Revista fictícia",year:"2025",link:"https://example.invalid/"+n,downloads:n});
const rows=[row(1,1),row(1,2),row(4,3),row(2,4)];
const plan=()=>({sourceDigest:prepareClassification(rows).sourceDigest,assignments:[{index:0,domain_id:3},{index:1,domain_id:1},{index:2,domain_id:2},{index:3,domain_id:2}]});
test("legacy preparation contains no assumed classification and all three official domain names",()=>{
 const p=prepareClassification(rows);assert.equal(p.recordCount,4);assert.deepEqual(p.assignments.map(a=>a.domain_id),[null,null,null,null]);assert.deepEqual(Object.keys(p.domains),["1","2","3"]);assert.equal(p.requiresHumanReview,true);
 assert.throws(()=>migratePublications(rows,{sourceDigest:p.sourceDigest,assignments:p.assignments}),/ASSIGNMENT_INVALID/);
});
test("explicit per-record migration preserves all metadata, order, and independent choices for same old code",()=>{
 const before=JSON.stringify(rows),r=migratePublications(rows,plan());assert.equal(JSON.stringify(rows),before);assert.equal(r.recordCount,rows.length);assert.deepEqual(r.domainCounts,{1:1,2:2,3:1});
 assert.deepEqual(r.proposedRows.map(x=>x.domain_id),[3,1,2,2]);for(const [i,x] of r.proposedRows.entries()){const {subarea_id,...old}=rows[i],{domain_id,...next}=x;assert.deepEqual(next,old);assert.equal(Object.hasOwn(x,"subarea_id"),false);}
 assert.equal(safety.validate("publications",r.proposedRows),true);assert.equal(r.requiresHumanReview,true);for(const k of ["path","baseSha","content","token","approval"])assert.equal(Object.hasOwn(r,k),false);
});
test("migration rejects incomplete, duplicate, invalid, missing and fabricated assignments",()=>{
 for(const assignments of [[],[{index:0,domain_id:1}],plan().assignments.map((a,i)=>i===3?{index:0,domain_id:1}:a),plan().assignments.map((a,i)=>i===3?{index:3,domain_id:4}:a),plan().assignments.map((a,i)=>i===3?{index:3,domain_id:"2"}:a),plan().assignments.map((a,i)=>i===3?{index:4,domain_id:1}:a)])assert.throws(()=>migratePublications(rows,{...plan(),assignments}));
});
test("migration is bound to exact source and rejects changed metadata, reordered records or invalid legacy schema",()=>{
 assert.throws(()=>migratePublications([...rows].reverse(),plan()),/PLAN_UNCONFIRMED/);
 assert.throws(()=>migratePublications([{...rows[0],title:"Alterado"},...rows.slice(1)],plan()),/PLAN_UNCONFIRMED/);
 for(const bad of [{...rows[0],subarea_id:5},{...rows[0],domain_id:2},{...rows[0],title:"<script>x</script>"}])assert.throws(()=>prepareClassification([bad]));
 assert.equal(safety.validate("publications",rows),false);
});
test("active model rejects obsolete code and enforces exactly three domain IDs",()=>{
 const r=migratePublications(rows,plan()).proposedRows[0];for(const id of [0,4,"1",null])assert.equal(safety.validate("publications",[{...r,domain_id:id}]),false);
 assert.equal(safety.validate("publications",[{...r,subarea_id:1}]),false);
 assert.deepEqual(safety.DOMAIN_IDS,[1,2,3]);
});