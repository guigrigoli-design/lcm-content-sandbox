"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process");
(async()=>{
 const polished=process.argv.includes("--polished-ui");
 const origin="http://127.0.0.1:4191",server=spawn(process.execPath,["tools/admin-center/serve-institutional-local.cjs",...(polished?["--polished-ui"]:[])],{stdio:"inherit"});let browser;
 try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({headless:true});const context=await browser.newContext(),posts=[],errors=[],external=[];
  await context.route("**/*",r=>{if(!r.request().url().startsWith(origin+"/")){external.push(r.request().url());return r.abort();}if(r.request().method()==="POST")posts.push(r.request().url());return r.continue();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin);
  const admin=page.locator("#institutional-admin"),field=page.locator('[data-field="intro"][data-language="pt"]');
  assert.equal(await admin.isVisible(),false);
  await page.locator("#fixture-researcher").click();await page.waitForFunction(()=>document.getElementById("fixture-auth-status").textContent==="authorized researcher");assert.equal(await admin.isVisible(),false);
  await page.locator("#fixture-logout").click();await page.locator("#fixture-admin").click();await page.locator("#fixture-mfa").waitFor();assert.equal(await admin.isVisible(),false);
  await page.locator("#fixture-mfa").click();await admin.waitFor();await page.locator("#connected-load").click();await field.waitFor();
  if(polished){
   for(const width of [1440,1024,768,390,320]){await page.setViewportSize({width,height:900});const overflow=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,root:Math.ceil(document.getElementById("institutional-admin").getBoundingClientRect().right),elements:[...document.querySelectorAll("#institutional-admin, #institutional-admin *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(e=>e.id||e.tagName)}));assert(overflow.document<=overflow.viewport,"horizontal overflow "+width+" "+JSON.stringify(overflow));}
   await page.setViewportSize({width:1440,height:900});
   const a=await page.locator("#editor-wrap").boundingBox(),b=await page.locator("#preview-wrap").boundingBox();assert(Math.abs(a.y-b.y)<5&&b.x>a.x+a.width-2,"intro side by side");
   assert.match(await page.locator("#total").textContent(),/Orientadores de IC:.*Documentação de IC:.*Alunos de iniciação científica:/);
   assert.equal(await page.locator("#connected-result").evaluate(e=>e.closest(".review")!==null),true);
   await page.locator("#inventory-title").click();assert.equal(await page.locator("#inventory").isVisible(),false);await page.locator("#inventory-title").click();
   await page.locator("#language").selectOption("en");assert.equal(await page.locator("#preview p").getAttribute("lang"),"en");await page.locator("#language").selectOption("pt");
   await page.locator('[data-section="news"]').click();assert.equal(await page.locator("#editor-wrap").isVisible(),true);await page.locator('[data-section="events"]').click();assert.equal(await page.locator("#editor-wrap").isVisible(),true);await page.locator('[data-section="intro"]').click();
  }
  assert.equal(await page.locator("#connected-rehearse").isVisible(),false);assert.equal(await page.locator("#observation-heading").isVisible(),false);assert.equal(await page.locator("#simulation-submit").count(),0);
  await field.fill("Texto de ensaio institucional integrado.");await page.locator('#editor button[type="submit"]').click();await page.locator("#connected-prepare").click();
  await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Digest:"));
  assert.equal(await page.locator("#connected-rehearse").isDisabled(),true);
  page.once("dialog",d=>d.accept());await page.locator("#reset-all").click();
  await page.locator('[data-section="ic.students"]').click();assert.equal(await page.locator('[data-field="domain_id"]').count(),0);
  await page.locator("#admission-domain").selectOption("2");for(const [id,value] of [["admission-pt","Pesquisador"],["admission-en","Researcher"],["admission-es","Investigador"]])await page.locator("#"+id).fill(value);
  await page.locator("#admission-photo").selectOption({index:1});await page.locator('#admission-form button[type="submit"]').click();await page.waitForFunction(()=>document.getElementById("admission-result").textContent.includes("Nenhum cadastro alterado"));
  await page.locator("#fixture-logout").click();await admin.waitFor({state:"hidden"});assert.equal(await page.locator("#admission-result").textContent(),"");assert.equal(await page.locator("#connected-result").textContent(),"");
  assert.deepEqual(posts,[origin+"/api/admin/snapshot",origin+"/api/admin/prepare",origin+"/api/admin/admission/prepare"]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log("INSTITUTIONAL_LOCAL_BROWSER: MFA, editorial, IC, unavailable write controls and logout passed");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
