"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process");
(async()=>{
 const origin="http://127.0.0.1:4190",server=spawn(process.execPath,["tools/admin-center/serve-connected.cjs"],{stdio:"inherit"});let browser;
 try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({headless:true});const context=await browser.newContext(),posts=[],external=[],errors=[];
  await context.route("**/*",r=>{if(!r.request().url().startsWith(origin+"/")){external.push(r.request().url());return r.abort();}if(r.request().method()==="POST")posts.push(r.request().url());return r.continue();});
  const page=await context.newPage();const fixtureRequests=[];page.on('request',r=>{if(/\/(?:academic|members|structure|ic|intro|admin)-fixtures\.js$/.test(r.url()))fixtureRequests.push(r.url());});page.on("pageerror",e=>errors.push(e.message));await page.goto(origin+"/institutional");
  const admin=page.locator("#institutional-admin"),field=page.locator('[data-field="intro"][data-language="pt"]');
  assert.equal(await admin.isVisible(),false);assert.equal(await page.locator("#connected-token").count(),0);assert.equal(await field.count(),0);assert.equal(await page.evaluate(()=>typeof globalThis.LCMAdminFixtures),"undefined");
  await page.locator("#fixture-researcher").click();await page.waitForFunction(()=>document.getElementById("fixture-auth-status").textContent==="authorized researcher");assert.equal(await admin.isVisible(),false);
  await page.locator("#fixture-logout").click();await page.locator("#fixture-admin").click();await page.locator("#fixture-mfa").waitFor();assert.equal(await admin.isVisible(),false);assert.equal(posts.length,0);
  await page.locator("#fixture-mfa").click();await admin.waitFor();await page.locator("#connected-load").click();await field.waitFor();
  await field.fill("Texto institucional fictício.");await page.locator('#editor button[type="submit"]').click();await page.locator("#connected-prepare").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Digest:"));
  await page.locator("#fixture-logout").click();await admin.waitFor({state:"hidden"});assert.equal(await field.count(),0);assert.equal(await page.locator("#connected-result").textContent(),"");
  assert.deepEqual(posts,[origin+"/api/admin/snapshot",origin+"/api/admin/prepare"]);
  let entered,release,finished;const started=new Promise(r=>entered=r),hold=new Promise(r=>release=r),done=new Promise(r=>finished=r);
  await page.route("**/api/admin/snapshot",async route=>{const response=await route.fetch();entered();await hold;await route.fulfill({response});finished();});
  await page.locator("#fixture-admin").click();await page.locator("#fixture-mfa").waitFor();await page.locator("#fixture-mfa").click();await admin.waitFor();await page.locator("#connected-load").click();await started;
  await page.locator("#fixture-logout").click();await admin.waitFor({state:"hidden"});release();await done;await page.waitForFunction(()=>!document.getElementById("connected-load").disabled);
  assert.equal(await field.count(),0);assert.equal(await page.locator("#connected-revision").textContent(),"");assert.equal(await page.locator("#connected-result").textContent(),"");assert.equal(await page.locator("#connected-status").textContent(),"Acesso administrativo invalidado.");assert.deepEqual(external,[]);assert.deepEqual(fixtureRequests,[]);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  await page.unroute("**/api/admin/snapshot");
  await page.goto(origin+"/institutional-embedded");
  assert.equal(await admin.isVisible(),false);
  await page.locator("#fixture-admin").click();await page.locator("#fixture-mfa").waitFor();await page.locator("#fixture-mfa").click();await admin.waitFor();
  await page.locator("#connected-load").click();await field.waitFor();
  await page.locator('[data-section="host-only"]').click();assert.equal(await page.locator("#status").textContent(),"Host status");
  assert.equal(await page.locator('[data-section="host-only"]').getAttribute("aria-current"),null);
  await field.fill("Texto incorporado de teste.");await page.locator('#editor button[type="submit"]').click();
  assert.match(await page.locator("#lcm-admin-status").textContent(),/Alteração aplicada/);assert.equal(await page.locator("#status").textContent(),"Host status");
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator("#institutional-admin .shell").evaluate(e=>getComputedStyle(e).gridTemplateColumns.trim().split(/\s+/).length),1);
  await page.locator("#fixture-logout").click();await admin.waitFor({state:"hidden"});assert.equal(await field.count(),0);assert.equal(await page.locator("#status").textContent(),"Host status");
  assert.deepEqual(external,[]);assert.deepEqual(fixtureRequests,[]);assert.deepEqual(errors,[]);
  console.log("INSTITUTIONAL_BROWSER: researcher denied, MFA required, shared session, prepare, logout cleanup; 0 external requests; 0 JS errors");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
