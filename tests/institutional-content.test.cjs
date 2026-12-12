"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
const {createIntro}=require("../tools/institutional-content/model.cjs"),f=require("../tools/institutional-content/fixtures.js"),safety=require("../js/content-safety.js"),{handler}=require("../tools/institutional-content/serve.cjs");
const make=()=>createIntro(f);
test("read-only conversion preserves the source exactly and no-change export is denied",()=>{
 const c=make();assert.equal(c.read().pt,f.intro.pt.replaceAll("<br>","\n"));c.apply(c.read());assert.deepEqual(c.source(),f.intro);assert.deepEqual(c.changes(),[]);assert.throws(()=>c.exportReview(),/NO_CHANGES/);
 c.source().pt="external";c.read().en="external";assert.deepEqual(c.source(),f.intro);
});
test("plain text paragraphs encoded as safe breaks, untouched languages preserved",()=>{
 const c=make();c.apply({...c.read(),pt:"Primeiro parágrafo.\n\nSegundo parágrafo.\r\nÚltima linha."});
 assert.equal(c.source().pt,"Primeiro parágrafo.<br><br>Segundo parágrafo.<br>Última linha.");assert.equal(c.source().en,f.intro.en);assert.equal(c.source().es,f.intro.es);
 assert.equal(safety.validate("intro",c.source()),true);assert.equal(safety.intro(c.source().pt),c.source().pt);assert.deepEqual(c.changes().map(x=>x.language),["pt"]);
});
test("legacy break variants preserved exactly, including revert to original",()=>{
 const intro={...f.intro,pt:"Linha 1<BR />Linha 2<br/>Linha 3"};const c=createIntro({intro});
 assert.equal(c.read().pt,"Linha 1\nLinha 2\nLinha 3");c.apply(c.read());assert.equal(c.source().pt,intro.pt);
 c.apply({...c.read(),pt:"Alterado"});c.apply({...c.read(),pt:"Linha 1\nLinha 2\nLinha 3"});assert.equal(c.source().pt,intro.pt);assert.deepEqual(c.changes(),[]);
});
test("invalid HTML, control characters, missing languages and unexpected keys rejected atomically",()=>{
 const c=make();for(const p of [{pt:"<script>alert(1)</script>"},{pt:"<img src=x onerror=alert(1)>"},{pt:"Linha<br>Outra"},{pt:"<!-- comentário -->"},{pt:"Texto\u0000"},{es:""},{es:"   "},{fr:"x"},{en:null}])assert.throws(()=>c.apply({...c.read(),...p}));
 assert.throws(()=>c.apply({pt:"x",en:"x"}));assert.deepEqual(c.source(),f.intro);assert.throws(()=>createIntro({intro:{pt:"x"}}));
});
test("comparison signs, accents and ampersands remain text and render safely",()=>{
 const c=make();c.apply({...c.read(),pt:"Ciência & inovação: 2 < 3 e 5 > 4. Ação."});
 assert.equal(c.read().pt,"Ciência & inovação: 2 < 3 e 5 > 4. Ação.");
 const html=safety.intro(c.source().pt);assert.match(html,/&amp;/);assert.match(html,/&lt; 3/);assert.match(html,/&gt; 4/);
});
test("encoded length limit is enforced after conversion; failed apply is atomic",()=>{
 const c=make();c.apply({...c.read(),pt:"a".repeat(12000)});assert.equal(c.source().pt.length,12000);
 const before=c.source();for(const x of ["a".repeat(12001),"a".repeat(11998)+"\nb"])assert.throws(()=>c.apply({...c.read(),pt:x}));assert.deepEqual(c.source(),before);
});
test("review report includes all changes and no writer envelope; reset restores original",()=>{
 const c=make();c.apply({...c.read(),en:"New fictional text",es:"Nuevo texto ficticio"});const x=c.exportReview();
 assert.equal(x.syntheticOnly,true);assert.equal(x.requiresHumanReview,true);assert.deepEqual(x.changes.map(y=>y.language),["en","es"]);assert.equal(x.proposedData.pt,f.intro.pt);
 for(const k of ["path","baseSha","content","token","approval"])assert.equal(Object.hasOwn(x,k),false);x.proposedData.pt="external";assert.equal(c.source().pt,f.intro.pt);c.reset();assert.deepEqual(c.source(),f.intro);
});
test("server restricts exact routes, Host and browser connections",()=>{
 const req=(url,method="GET",host="127.0.0.1:4188")=>{const headers={};let status=200,body;handler({url,method,headers:{host}},{setHeader:(k,v)=>headers[k]=v,writeHead:n=>status=n,end:b=>body=b});return {headers,status,body};};
 for(const p of ["/","/catalog.css","/model.js","/fixtures.js","/editor.js","/safety.js"]){const a=req(p);assert.equal(a.status,200);assert.ok(a.body.length);assert.ok(a.headers["Content-Security-Policy"].includes("connect-src 'none'"));}
 for(const p of ["/data_intro.json","/README.md","/../README.md","/fixtures.js?x=1"])assert.equal(req(p).status,404);assert.equal(req("/","POST").status,405);assert.equal(req("/","GET","other.invalid").status,403);
});
test("browser entrypoints parse and avoid HTML injection sinks and network APIs",()=>{
 for(const p of ["editor.js","model.cjs","fixtures.js"]){const s=fs.readFileSync(path.join(__dirname,"../tools/institutional-content",p),"utf8");new Script(s);assert.doesNotMatch(s,/\.innerHTML\s*=|insertAdjacentHTML\s*\(|\bfetch\s*\(|XMLHttpRequest/);}
});