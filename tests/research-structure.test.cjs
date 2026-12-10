"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const {createStructure,FIELDS}=require("../tools/research-structure/model.cjs"),f=require("../tools/research-structure/fixtures.js"),{handler}=require("../tools/research-structure/serve.cjs");
const make=()=>createStructure(f),input=d=>Object.fromEntries(FIELDS.map(k=>[k,d[k]]));
test("three official domains aggregate both researchers and publications",()=>{
 const i=make().inventory();assert.deepEqual(i.domains,[{id:1,researchers:2,publications:1},{id:2,researchers:0,publications:1},{id:3,researchers:1,publications:2}]);assert.deepEqual(i.orphanResearchers,[]);assert.deepEqual(i.orphanPublications,[]);assert.equal(i.researcherTotal,3);assert.equal(i.publicationTotal,4);
});
test("rejects missing, duplicate, fourth or renamed domain and invalid affiliations",()=>{
 for(const p of [{domains:f.domains.slice(0,2)},{domains:[...f.domains,f.domains[0]]},{domains:[...f.domains,{...f.domains[0],id:4}]},{domains:[{...f.domains[0],title:{...f.domains[0].title,pt:"Outro"}},...f.domains.slice(1)]},{researchers:[{...f.researchers[0],domain_id:4}]},{publications:[{...f.publications[0],domain_id:4}]}])assert.throws(()=>createStructure({...f,...p}));
});
test("updates preserve domain titles, identity, order, other rows and affiliations",()=>{
 const c=make(),before=c.inventory(),d=f.domains[0];c.update(1,{...input(d),description:{...d.description,pt:"Nova descrição"}});
 assert.deepEqual(c.inventory(),before);assert.deepEqual(c.list()[0].title,d.title);assert.deepEqual(c.list().slice(1),f.domains.slice(1));assert.deepEqual(c.changes(),[{id:1,operation:"update",fields:["description"]}]);
 for(const extra of [{id:4},{title:d.title},{subarea_id:1},{domain_id:2}])assert.throws(()=>c.update(1,{...input(d),...extra}));
 assert.throws(()=>c.update(4,input(d)));assert.equal(c.append,undefined);assert.equal(c.remove,undefined);
});
test("rejects incomplete or malicious descriptions and unapproved image refs",()=>{
 const c=make(),d=input(f.domains[0]);for(const p of [{description:{pt:"x",en:"x"}},{description:{pt:"<script>x</script>",en:"x",es:"x"}},{image:"../x.png"},{image:"https://images.unsplash.com/x"},{image:"unknown.png"}])assert.throws(()=>c.update(1,{...d,...p}));assert.deepEqual(c.list(),f.domains);
 c.update(1,{...d,image:f.assets[1]});assert.equal(c.list()[0].image,f.assets[1]);
});
test("search, translation order, defensive copies and reset",()=>{
 const c=make(),d=input(f.domains[0]);assert.equal(c.search("ciencia")[0].id,1);assert.equal(c.search("Preparo")[0].id,2);
 c.update(1,{...d,description:{es:d.description.es,en:d.description.en,pt:d.description.pt}});assert.deepEqual(c.changes(),[]);
 c.list()[0].title.pt="external";c.inventory().domains[0].researchers=99;assert.equal(c.inventory().domains[0].researchers,2);c.update(1,{...d,image:f.assets[1]});c.reset();assert.deepEqual(c.list(),f.domains);
});
test("review report is synthetic, non-executable and has unified domain inventory",()=>{
 const c=make();assert.throws(()=>c.exportReview(),/NO_CHANGES/);c.update(1,{...input(f.domains[0]),image:f.assets[1]});const r=c.exportReview();assert.equal(r.syntheticOnly,true);assert.equal(r.requiresHumanReview,true);assert.equal(r.referenceInventory.domains.length,3);assert.equal(r.referenceInventory.subareaGroups,undefined);for(const k of ["path","baseSha","content","approval","token"])assert.equal(Object.hasOwn(r,k),false);
});
test("server restricts routes and browser connections",()=>{
 const req=(url,method="GET",host="127.0.0.1:4186")=>{const headers={};let status=200,body;handler({url,method,headers:{host}},{setHeader:(k,v)=>headers[k]=v,writeHead:n=>status=n,end:b=>body=b});return {headers,status,body};};
 for(const p of ["/","/catalog.css","/model.js","/fixtures.js","/editor.js","/safety.js"]){const a=req(p);assert.equal(a.status,200);assert.ok(a.body.length);assert.ok(a.headers["Content-Security-Policy"].includes("connect-src 'none'"));}
 for(const p of ["/data_domains.json","/README.md","/../README.md","/fixtures.js?x=1"])assert.equal(req(p).status,404);assert.equal(req("/","POST").status,405);assert.equal(req("/","GET","other.invalid").status,403);
});
test("browser scripts parse; obsolete add-domain and subarea controls absent",()=>{
 for(const p of ["editor.js","model.cjs","fixtures.js"]){const s=fs.readFileSync(path.join(__dirname,"../tools/research-structure",p),"utf8");new Script(s);assert.doesNotMatch(s,/\.innerHTML\s*=|insertAdjacentHTML\s*\(|\bfetch\s*\(|XMLHttpRequest/);}
 const html=fs.readFileSync(path.join(__dirname,"../tools/research-structure/index.html"),"utf8");assert.doesNotMatch(html,/id="new"|id="subareas"|Subáreas/);
});