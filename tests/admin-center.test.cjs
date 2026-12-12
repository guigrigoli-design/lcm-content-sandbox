"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const {createCenter,SECTIONS}=require("../tools/admin-center/model.cjs");
const f=require("../tools/admin-center/fixtures.js");
const {handler}=require("../tools/admin-center/serve.cjs");
const make=()=>createCenter(f);
const fields=(row,keys)=>Object.fromEntries(keys.map(k=>[k,row[k]]));
test("one synthetic snapshot drives all modules and three official domain counts",()=>{
 const c=make(),s=c.snapshot(),inv=c.inventory();
 assert.equal(SECTIONS.length,12);assert.deepEqual(inv.domains.map(x=>x.id),[1,2,3]);
 assert.deepEqual(inv.domains.map(x=>x.researchers),[1,1,0]);
 assert.deepEqual(inv.domains.map(x=>x.publications),[1,1,0]);
 assert.equal(inv.counts.students,2);assert.ok(inv.domains.every(x=>!Object.hasOwn(x,"students")));
 assert.deepEqual(s.researchers,f.data.researchers);assert.deepEqual(s.publications,f.data.publications);
 assert.deepEqual(c.changes(),[]);assert.throws(()=>c.exportReview(),/NO_CHANGES/);
});
test("researcher and publication counts update independently of unclassified IC students",()=>{
 const c=make(),s=c.snapshot(),r=s.researchers[0],p=s.publications[0],student=s.ic.students[0];
 c.edit("researchers",0,{...fields(r,["domain_id","name","role","lattes","photo"]),domain_id:3});
 c.edit("publications",0,{...fields(p,["domain_id","title","authors","journal","year","link"]),domain_id:3});
 c.edit("ic.students",0,{...fields(student,["year","join_date","name","role","bio","lattes","photo"]),name:"Aluno revisado"});
 assert.deepEqual(c.inventory().domains.map(x=>[x.researchers,x.publications]),[[0,0],[1,1],[1,1]]);
 assert.deepEqual(c.changes().map(x=>x.section),["researchers","publications","ic.students"]);
 assert.equal(c.inventory().orphans,0);
});
test("institutional text retains untouched language bytes and blocks HTML",()=>{
 const c=make(),before=c.snapshot().intro,read=c.readIntro();
 c.applyIntro({...read,pt:"Novo texto de teste.\n\nSegundo parágrafo."});
 assert.equal(c.snapshot().intro.pt,"Novo texto de teste.<br><br>Segundo parágrafo.");
 assert.equal(c.snapshot().intro.en,before.en);assert.equal(c.snapshot().intro.es,before.es);
 assert.throws(()=>c.applyIntro({...c.readIntro(),pt:"<script>alert(1)</script>"}));
 assert.equal(c.snapshot().intro.pt,"Novo texto de teste.<br><br>Segundo parágrafo.");
 c.reset("intro");assert.deepEqual(c.snapshot().intro,before);
});
test("domain titles and IDs are immutable, descriptions editable, links tracked",()=>{
 const c=make(),d=c.select("domains_info")[0];const altered={description:{...d.description,pt:"Nova descrição sintética"},image:d.image};
 c.edit("domains_info",1,altered);
 assert.equal(c.select("domains_info")[0].title.pt,d.title.pt);
 assert.deepEqual(c.changes(),[{section:"domains_info",index:0,operation:"update",fields:["description"]}]);
 const previous=c.snapshot();
 assert.throws(()=>c.edit("domains_info",9,altered));assert.throws(()=>c.append("domains_info",altered));
 assert.deepEqual(c.snapshot(),previous);
});
test("invalid edits and injected fields roll back atomically across the center",()=>{
 const c=make(),r=c.select("researchers")[0],original=c.snapshot();
 for(const patch of [{domain_id:4},{name:"<img src=x>"},{user_id:"privilege"},{lattes:"javascript:alert(1)"}])
  assert.throws(()=>c.edit("researchers",0,{...fields(r,["domain_id","name","role","lattes","photo"]),...patch}));
 assert.deepEqual(c.snapshot(),original);
 assert.throws(()=>createCenter({data:{...f.data,researchers:[{...r,domain_id:99}]},assets:f.assets}),/INVALID_BASELINE/);
 assert.throws(()=>createCenter({data:{...f.data,adminUsers:[]},assets:f.assets}),/INVALID_BASELINE/);
});
test("noneditable sections and account controls cannot be mutated",()=>{
 const c=make();
 for(const id of ["intro"])assert.throws(()=>c.edit(id,0,{}),/NOT_EDITABLE/);
 for(const id of ["domains_info","intro"])assert.throws(()=>c.append(id,{}),/APPEND_DENIED/);
 for(const id of ["auth","users","governance","__proto__"])assert.throws(()=>c.edit(id,0,{}),/NOT_EDITABLE/);
 assert.throws(()=>c.reset("auth"));assert.throws(()=>c.select("auth"));
 assert.deepEqual(c.changes(),[]);
});
test("IC sections and academic metadata can coexist without double source copies",()=>{
 const c=make(),p=c.select("publications")[0],doc=c.select("ic.docs")[0],oldDownloads=p.downloads;
 c.edit("publications",0,{...fields(p,["domain_id","title","authors","journal","year","link"]),title:"Artigo novo"});
 c.edit("ic.docs",0,{...doc,title:"Documento novo"});
 assert.equal(c.select("publications")[0].downloads,oldDownloads);
 assert.equal(c.select("ic.docs")[0].title,"Documento novo");
 assert.deepEqual(c.changes().map(x=>x.section),["publications","ic.docs"]);
 c.reset("ic.docs");assert.equal(c.changes().length,1);
 c.resetAll();assert.deepEqual(c.snapshot(),f.data);
});
test("append, no implicit domain choice, append-only stable indices",()=>{
 const c=make(),r=c.select("researchers")[0],input=fields(r,["domain_id","name","role","lattes","photo"]);
 assert.throws(()=>c.append("researchers",{...input,domain_id:null}));
 c.append("researchers",{...input,domain_id:3,name:"Novo integrante sintético",photo:f.assets.members[0],lattes:"https://lattes.cnpq.br/0000000000000004"});
 assert.equal(c.select("researchers").length,3);assert.equal(c.inventory().domains[2].researchers,1);
 assert.deepEqual(c.changes(),[{section:"researchers",index:2,operation:"append",fields:["domain_id","name","role","lattes","photo"]}]);
 const out=c.snapshot();out.researchers[2].name="TAMPER";assert.equal(c.select("researchers")[2].name,"Novo integrante sintético");
});
test("global review includes all sections changed but cannot be passed as an authorized writer envelope",()=>{
 const c=make();c.applyIntro({...c.readIntro(),en:"English synthetic change"});
 const p=c.select("publications")[0];
 c.edit("publications",0,{...fields(p,["domain_id","title","authors","journal","year","link"]),title:"Revised synthetic work"});
 const report=c.exportReview();
 assert.deepEqual(report.changes.map(x=>x.section),["intro","publications"]);
 assert.deepEqual(Object.keys(report.proposedSections),["intro","publications"]);
 assert.equal(report.syntheticOnly,true);assert.equal(report.requiresHumanReview,true);assert.equal(report.writeEnabled,false);
 for(const k of ["repository","path","baseSha","content","token","approval","actorId"])assert.equal(Object.hasOwn(report,k),false);
 report.proposedSections.publications[0].title="EXTERNAL";assert.equal(c.select("publications")[0].title,"Revised synthetic work");
});
test("exact loopback routes only, no browser network or wildcard file serving",()=>{
 const invoke=(url,method="GET",host="127.0.0.1:4189")=>{
  const h={};let status=200,body;handler({url,method,headers:{host}},
   {setHeader:(k,v)=>h[k]=v,writeHead:n=>status=n,end:b=>body=b});
  return {status,headers:h,body};
 };
 const allowed=["/","/admin.css","/admin-editor.js","/admin-model.js","/admin-fixtures.js","/safety.js",
 "/academic-model.js","/members-model.js","/structure-model.js","/ic-model.js","/intro-model.js",
 "/academic-fixtures.js","/members-fixtures.js","/structure-fixtures.js","/ic-fixtures.js","/intro-fixtures.js"];
 for(const url of allowed){const result=invoke(url);assert.equal(result.status,200,url);assert.ok(result.body.length);assert.match(result.headers["Content-Security-Policy"],/connect-src 'none'/);}
 for(const url of ["/data_news.json","/data_events.json","/README.md","/../README.md","/admin-fixtures.js?q=x","/bad"])
  assert.equal(invoke(url).status,404,url);
 assert.equal(invoke("/","POST").status,405);assert.equal(invoke("/","GET","external.invalid").status,403);
});
test("browser entrypoints are syntactically valid, avoid HTML injection and network calls",()=>{
 for(const file of ["editor.js","model.cjs","fixtures.js"]){
  const src=fs.readFileSync(path.join(__dirname,"../tools/admin-center",file),"utf8");new Script(src);
  assert.doesNotMatch(src,/\.innerHTML\s*=|insertAdjacentHTML\s*\(|\bfetch\s*\(|\bXMLHttpRequest\b/);
 }
 const html=fs.readFileSync(path.join(__dirname,"../tools/admin-center/index.html"),"utf8");
 assert.match(html,/SANDBOX ISOLADO/);assert.match(html,/data-section="governance"/);
 assert.doesNotMatch(html,/onerror=|onclick=|<iframe/i);
});
test("editorial drafts are validated, event identifiers immutable, new events inactive by explicit input",()=>{
 const c=make(),n=c.select("news")[0],event=c.select("events")[0],{id,...input}=event;
 c.edit("news",0,{...n,title:{...n.title,pt:"Notícia revisada"}});
 assert.equal(c.select("news")[0].title.en,n.title.en);
 const before=c.snapshot();
 for(const patch of [{image:"https://example.invalid/x.png"},{title:{...n.title,pt:"<script>x</script>"}}])assert.throws(()=>c.edit("news",0,{...n,...patch}));
 assert.throws(()=>c.edit("events",0,{...input,id:99}));
 assert.throws(()=>c.edit("events",0,{...input,material_link:"javascript:alert(1)"}));
 assert.deepEqual(c.snapshot(),before);
 c.edit("events",0,{...input,active:false});assert.equal(c.select("events")[0].id,id);
 c.append("events",{...input,active:false});assert.equal(c.select("events")[1].id,id+1);
 assert.deepEqual(Object.keys(c.exportReview().proposedSections),["news","events"]);
 c.reset("events");assert.deepEqual(c.select("events"),f.data.events);
});

test("IC students are not counted in domains and reject direct classification",()=>{
 const c=make(),r=c.select("ic.students")[0],before=c.snapshot();
 for(const id of [1,2,3,null])assert.throws(()=>c.edit("ic.students",0,{...r,domain_id:id}));
 assert.deepEqual(c.snapshot(),before);assert.equal(c.inventory().counts.students,2);
});
