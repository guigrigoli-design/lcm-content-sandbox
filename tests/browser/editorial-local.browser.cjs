"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process");
(async()=>{
 const origin="http://127.0.0.1:4191",server=spawn(process.execPath,["tools/admin-center/serve-institutional-local.cjs","--polished-ui"],{stdio:"inherit"});let browser;
 try{
  let ready=false;for(let i=0;i<50;i++){try{if((await fetch(origin)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert(ready);
  browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:900}}),calls=[],external=[],errors=[];
  await context.route("**/*",async r=>{const q=r.request();if(!q.url().startsWith(origin+"/")){external.push(q.url());return r.abort();}if(q.method()==="POST")calls.push(new URL(q.url()).pathname);return r.continue();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin);
  const $=id=>page.locator("#"+id),nav=s=>page.locator('[data-section="'+s+'"]').click(),field=(k,l)=>page.locator('[data-field="'+k+'"]'+(l?'[data-language="'+l+'"]':''));
  const apply=()=>page.locator('#editor button[type="submit"]').click(),reset=async()=>{page.once("dialog",d=>d.accept());await $("reset-all").click();};
  const prepare=async path=>{await $("connected-prepare").click();await page.waitForFunction(p=>document.getElementById("connected-result").textContent.includes(p),path);assert.match(await $("connected-status").textContent(),/Nenhuma submissão/);};
  await $("fixture-admin").click();await $("fixture-mfa").click();await $("connected-load").click();await field("intro","pt").waitFor();
  await nav("news");assert.equal(await page.locator("#fields fieldset").count(),3);
  const original=await field("title","pt").inputValue(),english=await field("title","en").inputValue(),spanish=await field("title","es").inputValue();
  await field("title","pt").fill("Notícia sintética revisada");await apply();
  assert.equal(await field("title","en").inputValue(),english);assert.equal(await field("title","es").inputValue(),spanish);
  await $("language").selectOption("es");assert.equal(await $("preview").locator("h3").textContent(),spanish);
  await prepare("data_news.json");await reset();await nav("news");assert.equal(await field("title","pt").inputValue(),original);
  await $("new").click();for(const l of ["pt","en","es"]){await field("title",l).fill("Synthetic news "+l);await field("desc",l).fill("Synthetic description "+l);}
  await field("image").selectOption("synthetic-news.png");await apply();assert.equal(await $("records").locator("button").count(),2);await prepare("data_news.json");await reset();
  await nav("events");assert.equal(await page.locator("#fields fieldset").count(),3);assert.equal(await field("active").locator("option").first().textContent(),"Ativo");await field("active").selectOption("false");await apply();
  assert.match(await $("preview").textContent(),/Inativo/);await prepare("data_events.json");await reset();
  await nav("events");await $("new").click();await field("day").fill("20");await field("time").fill("11:00");await field("material_link").fill("https://example.invalid/test");
  for(const l of ["pt","en","es"])for(const k of ["month","type","title","desc"])await field(k,l).fill("Synthetic "+k+" "+l);
  await apply();assert.equal(await $("records").locator("button").count(),2);await prepare("data_events.json");await reset();
  await nav("news");await field("title","pt").fill("Outra notícia sintética");await apply();await nav("events");await field("active").selectOption("false");await apply();
  assert.match(await $("revision").textContent(),/mais de um conjunto/);const n=calls.length;await $("connected-prepare").click();await page.waitForFunction(()=>document.getElementById("connected-status").textContent.includes("um arquivo por vez"));assert.equal(calls.length,n);
  await reset();await $("connected-disconnect").click();await $("connected-load").click();await field("intro","pt").waitFor();await nav("news");assert.equal(await field("title","pt").inputValue(),original);assert.equal(await $("records").locator("button").count(),1);
  await $("fixture-logout").click();await $("institutional-admin").waitFor({state:"hidden"});assert.equal(await $("fields").textContent(),"");assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  assert.deepEqual(calls,["/api/admin/snapshot",...Array(4).fill("/api/admin/prepare"),"/api/admin/snapshot"]);
  console.log("EDITORIAL_BROWSER: news and events update/append, trilingual preview, single-file boundary, immutable baseline and logout passed");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
