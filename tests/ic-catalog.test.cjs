"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const api=require("../tools/ic-catalog/model.cjs"),f=require("../tools/ic-catalog/fixtures.js"),safety=require("../js/content-safety.js"),{handler}=require("../tools/ic-catalog/serve.cjs"),migration=require("../tools/ic-catalog/legacy-students.cjs");
const make=()=>api.createIC(f),row=(b,i=0)=>JSON.parse(JSON.stringify(f.data[b][i]));
test("composite IC baseline and defensive copies; section update preserves both other sections",()=>{
 const c=make();assert.throws(()=>c.exportReview(),/NO_CHANGES/);c.list("coords")[0].name="external";c.update("coords",0,{...row("coords"),name:"Orientação revisada"});assert.equal(c.list("coords")[0].name,"Orientação revisada");assert.deepEqual(c.list("docs"),f.data.docs);assert.deepEqual(c.list("students"),f.data.students);assert.equal(f.data.coords[0].name,"Orientador sintético");
});
test("IC students have no domain; any classification field is rejected",()=>{
 const c=make(),r=row("students");
 for(const p of [{domain_id:1},{domain_id:2},{domain_id:3},{domain_id:null},{subarea_id:2}])assert.throws(()=>c.append("students",{...r,...p}));
 c.append("students",{...r,name:"Aluno novo"});assert.equal(c.search("students","aluno novo","2026")[0].index,2);assert.equal(c.list("students").length,3);
 assert.equal(Object.hasOwn(c.list("students")[2],"domain_id"),false);
});
test("real Gregorian dates and new year values; no arbitrary year-date equality assumption",()=>{
 for(const x of ["2024-02-29","2026-12-31"])assert.equal(api.validDate(x),true);
 for(const x of ["2025-02-29","2026-04-31","2026-13-01","2026-00-01","2026-03-00","31/01/2026","2026-1-01","1899-01-01"])assert.equal(api.validDate(x),false);
 const c=make();for(const p of [{date:"2025-02-29"},{year:"2026"},{year:2101}])assert.throws(()=>c.update("docs",0,{...row("docs"),...p}));
 c.update("docs",0,{...row("docs"),date:"2024-02-29"});assert.equal(c.list("docs")[0].date,"2024-02-29");
 assert.throws(()=>c.append("students",{...row("students"),join_date:"2026-04-31"}));
});
test("new media, canonical 16-digit HTTPS Lattes and document links checked; legacy references preserved",()=>{
 const c=make();for(const p of [{photo:"../x.png"},{photo:"unknown.png"},{lattes:"http://lattes.cnpq.br/0000000000000001"},{lattes:"https://lattes.cnpq.br/1"},{lattes:"https://lattes.cnpq.br/0000000000000001?x=1"}])assert.throws(()=>c.append("coords",{...row("coords"),...p}));
 for(const link of ["file.pdf","http://example.invalid/x","javascript:alert(1)"])assert.throws(()=>c.append("docs",{...row("docs"),link}));
 const data=JSON.parse(JSON.stringify(f.data));data.coords[0].lattes="http://lattes.cnpq.br/123";data.docs[0].link="legacy.pdf";data.docs[0].date="15/02/2025";const d=api.createIC({data,assets:f.assets});
 d.update("coords",0,{...data.coords[0],name:"Nome revisto"});d.update("docs",0,{...data.docs[0],title:"Título revisto"});assert.equal(d.list("coords")[0].lattes,data.coords[0].lattes);assert.equal(d.list("docs")[0].link,"legacy.pdf");assert.equal(d.list("docs")[0].date,"15/02/2025");
});
test("invalid translations, markup, account attributes, sections and index fail atomically",()=>{
 const c=make();for(const p of [{role:{pt:"x",en:"x"}},{bio:{pt:"<script>x</script>",en:"x",es:"x"}},{user_id:"x"},{email:"x@example.invalid"},{active:true}])assert.throws(()=>c.update("students",0,{...row("students"),...p}));
 assert.deepEqual(c.list("students"),f.data.students);assert.throws(()=>c.update("docs",99,row("docs")));assert.throws(()=>c.list("auth"));assert.equal(c.remove,undefined);
});
test("combined review reports all changed sections, preserves order, reset is section-specific",()=>{
 const c=make();c.update("coords",0,{...row("coords"),bio:{es:row("coords").bio.es,pt:row("coords").bio.pt,en:row("coords").bio.en}});assert.deepEqual(c.changes(),[]);
 c.append("docs",{...row("docs"),title:"Novo edital"});c.update("students",0,{...row("students"),name:"Aluno revisado"});const x=c.exportReview();assert.equal(x.changes.length,2);assert.equal(x.syntheticOnly,true);assert.equal(x.requiresHumanReview,true);assert.deepEqual(x.proposedData.coords,f.data.coords);for(const k of ["path","baseSha","content","token","approval"])assert.equal(Object.hasOwn(x,k),false);x.proposedData.docs.length=0;assert.equal(c.list("docs").length,2);
 c.reset("students");assert.equal(c.changes().length,1);c.reset("docs");assert.throws(()=>c.exportReview(),/NO_CHANGES/);
});
test("institutional IC schema is already unclassified and needs no migration",()=>{
 const data=JSON.parse(JSON.stringify(f.data));
 assert.equal(safety.validate("ic",data),true);
 assert.deepEqual(migration.verifyUnclassified(data),{kind:"lcm-ic-unclassified-review-v2",studentCount:2,requiresMigration:false,domainAssigned:false});
 assert.throws(()=>migration.verifyUnclassified({...data,students:[{...data.students[0],domain_id:1}]}));
 assert.equal(migration.migrate,undefined);
});
test("server restricts exact GET routes, Host and browser connections",()=>{
 const req=(url,method="GET",host="127.0.0.1:4187")=>{const headers={};let status=200,body;handler({url,method,headers:{host}},{setHeader:(k,v)=>headers[k]=v,writeHead:n=>status=n,end:b=>body=b});return {headers,status,body};};
 for(const p of ["/","/catalog.css","/model.js","/fixtures.js","/editor.js","/safety.js"]){const a=req(p);assert.equal(a.status,200);assert.ok(a.body.length);assert.ok(a.headers["Content-Security-Policy"].includes("connect-src 'none'"));}
 for(const p of ["/data_ic.json","/README.md","/../README.md","/fixtures.js?x=1"])assert.equal(req(p).status,404);assert.equal(req("/","POST").status,405);assert.equal(req("/","GET","other.invalid").status,403);
});
test("browser entrypoints parse and use no HTML injection sinks or network APIs",()=>{
 for(const p of ["editor.js","model.cjs","fixtures.js"]){const s=fs.readFileSync(path.join(__dirname,"../tools/ic-catalog",p),"utf8");new Script(s);assert.doesNotMatch(s,/\.innerHTML\s*=|insertAdjacentHTML\s*\(|\bfetch\s*\(|XMLHttpRequest/);}
});