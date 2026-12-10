"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const {createStructure,FIELDS}=require("../tools/research-structure/model.cjs"),f=require("../tools/research-structure/fixtures.js"),{handler}=require("../tools/research-structure/serve.cjs");
const make=()=>createStructure(f),input=d=>Object.fromEntries(FIELDS.map(k=>[k,d[k]]));
test("researcher counts are by domain while publication subarea IDs remain independent",()=>{
 const c=make(),i=c.inventory();
 assert.deepEqual(i.domains,[{id:1,researchers:2},{id:2,researchers:0},{id:3,researchers:1}]);
 assert.deepEqual(i.subareaGroups,[{id:1,publications:1},{id:2,publications:1},{id:4,publications:2}]);
 assert.equal(i.mappingStatus,"NOT_DEFINED");assert.equal(i.researcherTotal,3);assert.equal(i.publicationTotal,4);assert.deepEqual(i.orphanResearchers,[]);
});
test("invalid domain IDs, duplicate IDs, malformed rows and orphan researchers fail closed",()=>{
 for(const d of [{domains:[...f.domains,f.domains[0]]},{domains:[{...f.domains[0],id:"1"},...f.domains.slice(1)]},{researchers:[{...f.researchers[0],domain_id:4}]},{publications:[{...f.publications[0],subarea_id:0}]},{assets:["../x.png"]}])assert.throws(()=>createStructure({...f,...d}));
});
test("domain updates preserve IDs, order, other rows and both independent inventories",()=>{
 const c=make(),before=c.inventory(),d=f.domains[0];c.update(1,{...input(d),title:{...d.title,pt:"Novo título fictício"}});
 assert.deepEqual(c.inventory(),before);assert.deepEqual(c.list().slice(1),f.domains.slice(1));assert.deepEqual(c.changes(),[{id:1,operation:"update",fields:["title"]}]);
 assert.throws(()=>c.update(1,{...input(d),id:99}));assert.throws(()=>c.update(99,input(d)));assert.equal(c.remove,undefined);
});
test("new domain receives max plus one, does not acquire publications with same identifier",()=>{
 const c=make(),id=c.append(input(f.domains[0]));assert.equal(id,4);assert.deepEqual(c.inventory().domains.at(-1),{id:4,researchers:0});assert.deepEqual(c.inventory().subareaGroups.at(-1),{id:4,publications:2});assert.equal(c.inventory().mappingStatus,"NOT_DEFINED");
 const d=createStructure({...f,domains:[{...f.domains[0],id:Number.MAX_SAFE_INTEGER}],researchers:[]});assert.throws(()=>d.append(input(f.domains[0])),/ID_EXHAUSTED/);
});
test("rejects missing translations, markup, arbitrary media, mapping fields and invalid changes atomically",()=>{
 const c=make(),d=input(f.domains[0]);
 for(const p of [{title:{pt:"x",en:"x"}},{description:{pt:"<script>x</script>",en:"x",es:"x"}},{image:"../x.png"},{image:"https://images.unsplash.com/x"},{image:"unapproved.png"},{subarea_id:1},{domain_id:3}])assert.throws(()=>c.update(1,{...d,...p}));
 assert.deepEqual(c.list(),f.domains);
});
test("approved image changes work, valid legacy image unchanged on unrelated edit",()=>{
 const c=createStructure({...f,domains:[{...f.domains[0],image:"./synthetic-domain-a.png"},...f.domains.slice(1)]}),d=input(c.list()[0]);
 c.update(1,{...d,description:{...d.description,pt:"Nova descrição"}});assert.equal(c.list()[0].image,d.image);
 c.update(1,{...d,image:f.assets[1]});assert.equal(c.list()[0].image,f.assets[1]);
});
test("search is accent insensitive; translation order does not produce false diff; reset and copies isolate state",()=>{
 const c=make(),d=input(f.domains[0]);assert.equal(c.search("alfa")[0].id,1);assert.equal(c.search("Beta")[0].id,2);
 c.update(1,{...d,title:{es:d.title.es,en:d.title.en,pt:d.title.pt}});assert.deepEqual(c.changes(),[]);
 c.list()[0].title.pt="external";c.inventory().domains[0].researchers=99;assert.equal(c.inventory().domains[0].researchers,2);
 c.append(d);c.reset();assert.deepEqual(c.list(),f.domains);
});
test("review report is explicitly synthetic and non-executable with no fabricated mapping",()=>{
 const c=make();assert.throws(()=>c.exportReview(),/NO_CHANGES/);c.append(input(f.domains[0]));const r=c.exportReview();assert.equal(r.requiresHumanReview,true);assert.equal(r.syntheticOnly,true);assert.equal(r.referenceInventory.mappingStatus,"NOT_DEFINED");for(const k of ["path","baseSha","content","approval","token"])assert.equal(Object.hasOwn(r,k),false);r.proposedRows.length=0;assert.equal(c.list().length,4);
});
test("server permits six explicit GET routes and denies nonlocal Host and connections from browser",()=>{
 const req=(url,method="GET",host="127.0.0.1:4186")=>{const headers={};let status=200,body;handler({url,method,headers:{host}},{setHeader:(k,v)=>headers[k]=v,writeHead:n=>status=n,end:b=>body=b});return {headers,status,body};};
 for(const p of ["/","/catalog.css","/model.js","/fixtures.js","/editor.js","/safety.js"]){const a=req(p);assert.equal(a.status,200);assert.ok(a.body.length);assert.ok(a.headers["Content-Security-Policy"].includes("connect-src 'none'"));}
 for(const p of ["/data_domains.json","/README.md","/../README.md","/fixtures.js?x=1"])assert.equal(req(p).status,404);assert.equal(req("/","POST").status,405);assert.equal(req("/","GET","other.invalid").status,403);
});
test("browser scripts parse without HTML injection sinks or network APIs",()=>{
 for(const p of ["editor.js","model.cjs","fixtures.js"]){const s=fs.readFileSync(path.join(__dirname,"../tools/research-structure",p),"utf8");new Script(s);assert.doesNotMatch(s,/\.innerHTML\s*=|insertAdjacentHTML\s*\(|\bfetch\s*\(|XMLHttpRequest/);}
});