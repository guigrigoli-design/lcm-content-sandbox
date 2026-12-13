"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process");
(async()=>{
 const origin="http://127.0.0.1:4191",server=spawn(process.execPath,["tools/admin-center/serve-institutional-local.cjs","--polished-ui","--draft-ui"],{stdio:"inherit"});let browser;
 try{
  let ready=false;for(let i=0;i<50;i++){try{if((await fetch(origin)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert(ready);
  browser=await chromium.launch({headless:true});const context=await browser.newContext(),calls=[],errors=[];
  await context.route("**/*",r=>{const q=r.request();assert(q.url().startsWith(origin+"/"));if(q.method()==="POST")calls.push(new URL(q.url()).pathname);return r.continue();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin);
  const $=id=>page.locator("#"+id),field=page.locator('[data-field="title"][data-language="pt"]'),apply=()=>page.locator('#editor button[type="submit"]').click(),status=s=>page.waitForFunction(v=>document.getElementById("draft-status").textContent.includes(v),s);
  async function login(){await $("fixture-admin").click();await $("fixture-mfa").click();await $("connected-load").click();await page.locator('[data-field="intro"][data-language="pt"]').waitFor();}
  await login();await page.locator('[data-section="news"]').click();const original=await field.inputValue();await field.fill("Notícia sintética salva");assert(await $("draft-save").isDisabled());await apply();await $("draft-save").click();await status("versão 1");
  await field.fill("Notícia sintética versão dois");await apply();await $("draft-save").click();await status("versão 2");
  await $("fixture-logout").click();await $("institutional-admin").waitFor({state:"hidden"});assert.equal(await $("draft-status").textContent(),"");assert.equal(await $("draft-choice").locator("option").count(),1);
  await page.reload();await login();await $("draft-list").click();await status("1 rascunho");await $("draft-choice").selectOption({index:1});await $("draft-load").click();await status("recuperado — versão 2");assert.equal(await field.inputValue(),"Notícia sintética versão dois");assert.match(await $("revision").textContent(),/1 alteração/);
  await $("connected-prepare").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("data_news.json"));
  page.once("dialog",d=>d.accept());await $("reset-all").click();await page.locator('[data-section="news"]').click();assert.equal(await field.inputValue(),original);
  await $("fixture-logout").click();await $("institutional-admin").waitFor({state:"hidden"});assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(calls,["/api/admin/snapshot","/api/admin/drafts/save","/api/admin/drafts/save","/api/admin/snapshot","/api/admin/drafts/list","/api/admin/drafts/load","/api/admin/prepare"]);
  console.log("DRAFT_UI_BROWSER: save, version, logout, reload, restore, prepare and original baseline preserved");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
