"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const {createMembers,FIELDS}=require("../tools/member-catalog/model.cjs"),f=require("../tools/member-catalog/fixtures.js"),{handler}=require("../tools/member-catalog/serve.cjs");
const input=(b,r)=>Object.fromEntries(FIELDS[b].map(k=>[k,r[k]]));
const make=b=>createMembers({bucket:b,rows:f[b],domains:f.domains,assets:f.assets});
test("member records, legacy HTTP and nested photo preserved on unrelated edits",()=>{
 for(const b of Object.keys(FIELDS)){
  const c=make(b),a=c.list();a[0].name="external mutation";assert.deepEqual(c.list(),f[b]);assert.throws(()=>c.exportReview(),/NO_CHANGES/);
  c.update(0,{...input(b,f[b][0]),name:"Nome sintético atualizado"});
  assert.equal(c.list()[0].lattes,f[b][0].lattes);assert.equal(c.list()[0].photo,f[b][0].photo);
  assert.deepEqual(c.list().slice(1),f[b].slice(1));assert.deepEqual(c.changes(),[{index:0,operation:"update",fields:["name"]}]);
  c.reset();assert.deepEqual(c.list(),f[b]);
 }
});
test("domain references are checked, search is accent insensitive, indices stable",()=>{
 const c=make("researchers"),row=input("researchers",f.researchers[0]);
 assert.equal(c.search("alfa","1")[0].index,0);assert.equal(c.search("phd")[0].index,0);assert.equal(c.search("beta","1").length,0);
 assert.throws(()=>c.update(0,{...row,domain_id:99}));assert.throws(()=>c.update(0,{...row,domain_id:"2"}));
 c.update(0,{...row,domain_id:3});assert.equal(c.search("alfa","3")[0].index,0);
 assert.throws(()=>createMembers({bucket:"researchers",rows:f.researchers,domains:[3],assets:f.assets}),/INVALID_BASELINE/);
});
test("new or changed photo must be an exact approved local asset; changed Lattes must be canonical HTTPS",()=>{
 const c=make("researchers"),row=input("researchers",f.researchers[0]);
 for(const patch of [{photo:"missing.png"},{photo:"../synthetic-portrait-a.png"},{photo:"https://images.unsplash.com/abc"},{lattes:"https://example.invalid/123"},{lattes:"http://lattes.cnpq.br/123"},{lattes:"https://lattes.cnpq.br/123?x=1"},{lattes:"https://lattes.cnpq.br.evil.invalid/123"},{lattes:"https://user@lattes.cnpq.br/123"}])assert.throws(()=>c.update(0,{...row,...patch}));
 assert.throws(()=>c.append(row));c.append({...row,name:"Novo sintético",photo:f.assets[0],lattes:"https://lattes.cnpq.br/0000000000000004"});
 assert.equal(c.list().length,3);
});
test("coordinator order is immutable and append uses max plus one",()=>{
 const c=make("coordinators"),row=input("coordinators",f.coordinators[0]);
 assert.throws(()=>c.update(0,{...row,order:99}));c.update(0,{...row,name:"Coordenação revisada"});assert.equal(c.list()[0].order,3);
 c.append({...row,name:"Nova coordenação"});assert.equal(c.list()[1].order,4);assert.equal(c.list()[0].order,3);
});
test("three languages required; malicious markup, injected fields and Auth properties rejected atomically",()=>{
 for(const b of Object.keys(FIELDS)){
  const c=make(b),row=input(b,f[b][0]),key=b==="researchers"?"role":"bio";
  for(const patch of [{[key]:{pt:"x",en:"x"}},{[key]:{pt:"<img src=x>",en:"x",es:"x"}},{name:"<script>x</script>"},{user_id:"synthetic"},{active:true},{email:"x@example.invalid"}])assert.throws(()=>c.update(0,{...row,...patch}));
  assert.deepEqual(c.list(),f[b]);
 }
});
test("translation field diff is value based; review report cannot be submitted to writer",()=>{
 const c=make("emeriti"),row=input("emeriti",f.emeriti[0]);
 c.update(0,{...row,bio:{es:row.bio.es,en:row.bio.en,pt:row.bio.pt}});assert.deepEqual(c.changes(),[]);
 c.update(0,{...row,bio:{...row.bio,es:"Nueva biografía"}});const report=c.exportReview();
 assert.deepEqual(report.changes,[{index:0,operation:"update",fields:["bio"]}]);assert.equal(report.requiresHumanReview,true);assert.equal(report.syntheticOnly,true);
 for(const k of ["path","baseSha","content","token","approval"])assert.equal(Object.hasOwn(report,k),false);
 report.proposedRows[0].bio.es="altered";assert.equal(c.list()[0].bio.es,"Nueva biografía");
});
test("reject unsupported buckets, malformed baseline, domain sets, assets and invalid index",()=>{
 for(const b of ["__proto__","projects","auth","news"])assert.throws(()=>createMembers({bucket:b,rows:[],domains:f.domains,assets:f.assets}));
 for(const extra of [{rows:[{}]},{domains:[1,1]},{domains:[]},{assets:["../x.png"]}])assert.throws(()=>createMembers({bucket:"researchers",rows:f.researchers,domains:f.domains,assets:f.assets,...extra}));
 assert.throws(()=>make("researchers").update(-1,{}));
});
test("server restricts GET routes, loopback Host and browser network",()=>{
 const invoke=(url,method="GET",host="127.0.0.1:4185")=>{const headers={};let status=200,body;handler({url,method,headers:{host}},{setHeader:(k,v)=>headers[k]=v,writeHead:n=>status=n,end:b=>body=b});return {status,headers,body};};
 for(const p of ["/README.md","/data_researchers.json","/../README.md","/fixtures.js?x=1","/private"])assert.equal(invoke(p).status,404);
 assert.equal(invoke("/","POST").status,405);assert.equal(invoke("/","GET","example.invalid").status,403);
 for(const p of ["/","/catalog.css","/model.js","/fixtures.js","/editor.js","/safety.js"]){const x=invoke(p);assert.equal(x.status,200);assert.ok(x.headers["Content-Security-Policy"].includes("connect-src 'none'"));assert.ok(x.body.length);}
});
test("browser scripts parse without HTML injection sinks or network APIs",()=>{
 for(const p of ["editor.js","model.cjs","fixtures.js"]){const s=fs.readFileSync(path.join(__dirname,"../tools/member-catalog",p),"utf8");new Script(s);assert.doesNotMatch(s,/\.innerHTML\s*=|insertAdjacentHTML\s*\(|\bfetch\s*\(|XMLHttpRequest/);}
});