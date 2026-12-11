"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process");
(async()=>{
 const origin="http://127.0.0.1:4190",server=spawn(process.execPath,["tools/admin-center/serve-connected.cjs"],{stdio:"inherit"});let browser;
 try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:390,height:844}}),external=[],errors=[],posts=[];
  await context.route("**/*",r=>{if(r.request().url().startsWith(origin+"/")){if(r.request().method()==="POST")posts.push(r.request().url());return r.continue();}external.push(r.request().url());return r.abort();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin);
  const field=page.locator('[data-field="intro"][data-language="pt"]');
  assert.equal(await page.locator("#connected-work").isVisible(),false);
  await page.locator("#connected-token").fill("synthetic.fixture.token");await page.locator("#connected-load").click();await field.waitFor();assert.equal(await page.locator("#connected-revision").textContent(),"a".repeat(40));
  assert.equal(await page.locator("#connected-token").inputValue(),"");await field.fill("Texto conectado de homologação.");await page.locator('#editor button[type="submit"]').click();await page.locator("#connected-prepare").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Digest:"));assert.match(await page.locator("#connected-result").textContent(),/data_intro.json/);
  assert.equal(await page.locator("#export").isVisible(),false);assert.equal(await page.locator("#admission-wrap").isVisible(),false);
  page.once("dialog",d=>d.accept());await page.locator("#connected-disconnect").click();assert.equal(await field.count(),0);assert.equal(await page.locator("#connected-work").isVisible(),false);
  await page.locator("#connected-token").fill("wrong.fixture.token");await page.locator("#connected-load").click();await page.waitForFunction(()=>document.getElementById("connected-status").textContent.includes("Não foi possível"));assert.equal(await page.locator("#connected-work").isVisible(),false);
  assert.deepEqual(posts,[origin+"/api/admin/snapshot",origin+"/api/admin/prepare",origin+"/api/admin/snapshot"]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log("CONNECTED_BROWSER: load, edit, prepare, disconnect, denied session; 0 external requests; 0 JS errors");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
