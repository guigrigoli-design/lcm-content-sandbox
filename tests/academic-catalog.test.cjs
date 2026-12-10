"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const {createCatalog,FIELDS}=require("../tools/academic-catalog/model.cjs"),fixtures=require("../tools/academic-catalog/fixtures.js"),{handler}=require("../tools/academic-catalog/serve.cjs");
const input=(bucket,row)=>Object.fromEntries(FIELDS[bucket].map(k=>[k,row[k]]));
const make=b=>createCatalog({bucket:b,rows:fixtures[b]});
test("catalog preserves original metadata and returns defensive copies",()=>{
 const c=make("publications"),a=c.list();a[0].downloads=0;
 assert.equal(c.list()[0].downloads,7);assert.throws(()=>c.exportReview(),/NO_CHANGES/);
 c.update(0,{...input("publications",a[0]),title:"Novo título sintético"});
 assert.equal(c.list()[0].downloads,7);assert.deepEqual(c.list()[1],fixtures.publications[1]);assert.deepEqual(c.changes(),[{index:0,operation:"update",fields:["title"]}]);
 c.reset();assert.deepEqual(c.list(),fixtures.publications);
});
test("filters search accents, year and category while retaining original indices",()=>{
 const c=make("theses");assert.equal(c.search("dissertacao","2024","Dissertação")[0].index,1);assert.equal(c.search("defesa","2024").length,0);
 const p=make("publications");assert.equal(p.search("LOGISTICA","","1")[0].index,0);
});
test("append allocates zero downloads; export is a non-executable synthetic report",()=>{
 const c=make("publications");c.append({...input("publications",fixtures.publications[0]),title:"Novo artigo"});
 const report=c.exportReview();assert.equal(report.proposedRows.at(-1).downloads,0);assert.equal(report.syntheticOnly,true);assert.equal(report.requiresHumanReview,true);
 for(const k of ["path","baseSha","content","token"])assert.equal(Object.hasOwn(report,k),false);
 report.proposedRows.length=0;assert.equal(c.list().length,3);
});
test("rejects bad years, unknown groups, markup, injected fields and non-HTTPS links without modifying rows",()=>{
 const c=make("publications"),row=input("publications",fixtures.publications[0]);
 for(const patch of [{year:2025},{year:"1800"},{domain_id:4},{domain_id:5},{domain_id:"2"},{title:"<script>x</script>"},{downloads:999},{link:"javascript:alert(1)"},{link:"http://example.invalid"}])assert.throws(()=>c.update(0,{...row,...patch}));
 assert.deepEqual(c.list(),fixtures.publications);
});
test("existing thesis PDF retained, new PDFs rejected, thesis type and year constrained",()=>{
 const c=make("theses"),row=input("theses",fixtures.theses[0]);
 c.update(0,{...row,title:"Tese revisada"});assert.equal(c.list()[0].file_link,"synthetic-legacy.pdf");
 for(const patch of [{file_link:"other.pdf"},{type:"Outro"},{year:"2025"}])assert.throws(()=>c.update(0,{...row,...patch}));
 assert.throws(()=>c.append(row));c.append({...row,file_link:"https://example.invalid/new"});assert.equal(c.list().at(-1).downloads,0);
});
test("rejects unsupported categories, malformed baseline and invalid record index",()=>{
 for(const b of ["news","projects","__proto__"])assert.throws(()=>createCatalog({bucket:b,rows:[]}));
 assert.throws(()=>createCatalog({bucket:"publications",rows:[{}]}));
 assert.throws(()=>make("publications").update(-1,{}));
});
test("server handler only serves allowlisted GET routes to loopback, with no network connection",()=>{
 const invoke=(url,method="GET",host="127.0.0.1:4184")=>{
  const headers={};let status=200,body;
  handler({url,method,headers:{host}},{setHeader:(k,v)=>headers[k]=v,writeHead:n=>status=n,end:b=>body=b});
  return {status,headers,body};
 };
 for(const p of ["/README.md","/data_news.json","/../README.md","/fixtures.js?x=1","/private"])assert.equal(invoke(p).status,404);
 assert.equal(invoke("/","POST").status,405);assert.equal(invoke("/","GET","evil.example").status,403);
 for(const p of ["/","/catalog.css","/model.js","/fixtures.js","/editor.js","/safety.js"]){const x=invoke(p);assert.equal(x.status,200);assert.ok(x.headers["Content-Security-Policy"].includes("connect-src 'none'"));assert.ok(x.body.length);}
});
test("browser entrypoints parse and DOM construction avoids HTML injection sinks",()=>{
 for(const p of ["editor.js","fixtures.js","model.cjs"]){
  const s=fs.readFileSync(path.join(__dirname,"../tools/academic-catalog",p),"utf8");new Script(s);assert.doesNotMatch(s,/\.innerHTML\s*=|insertAdjacentHTML\s*\(/);
 }
});