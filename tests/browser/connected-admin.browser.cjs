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
  page.once("dialog",d=>d.dismiss());await page.locator("#connected-rehearse").click();assert.equal(posts.length,2);
  page.once("dialog",d=>d.accept());await page.locator("#connected-rehearse").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Ensaio registrado"));assert.equal(await page.locator("#connected-rehearse").isDisabled(),true);
  assert.equal(await page.locator("#simulation-submit").isDisabled(),false);page.once("dialog",d=>d.dismiss());await page.locator("#simulation-submit").click();page.once("dialog",d=>d.accept());await page.locator("#simulation-submit").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Draft PR simulada nº 1"));assert.equal(await page.locator("#simulation-submit").isDisabled(),true);
  const editorialDigest=(await page.locator("#connected-result").textContent()).match(/[a-f0-9]{64}/)[0];
  await page.locator("#observation-digest").fill(editorialDigest);await page.locator("#observation-query").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Hash:"));
  assert.match(await page.locator("#observation-result").textContent(),/MATCHING_DRAFT_PR/);
  assert.equal(await page.locator("#observation-refer").evaluate(e=>e.disabled),false);
  await page.locator("#observation-decision").selectOption("refer_for_review");await page.locator("#observation-reason").selectOption("verified_draft");page.once("dialog",d=>d.accept());await page.locator("#observation-record").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Decisão registrada"));
  page.once("dialog",d=>d.accept());await page.locator("#reset-all").click();
  await page.locator('[data-section="ic.students"]').click();assert.equal(await page.locator("#admission-wrap").isVisible(),true);
  const before=await page.locator("#total").textContent();await page.locator("#admission-domain").selectOption("2");for(const [l,v] of [["pt","Pesquisador"],["en","Researcher"],["es","Investigador"]])await page.locator("#admission-"+l).fill(v);
  await page.locator("#admission-photo").selectOption({index:1});await page.locator("#admission-form button").click();await page.waitForFunction(()=>document.getElementById("admission-result").textContent.includes("Admissão validada"));assert.match(await page.locator("#admission-result").textContent(),/Domínio 2/);assert.equal(await page.locator("#total").textContent(),before);
  assert.equal(await page.locator("#simulation-submit").isDisabled(),false);page.once("dialog",d=>d.accept());await page.locator("#simulation-submit").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Draft PR simulada nº 2"));assert.equal(await page.locator("#total").textContent(),before);
  const admissionDigest=(await page.locator("#connected-result").textContent()).match(/[a-f0-9]{64}/)[0];
  await page.locator("#observation-kind").selectOption("admission");await page.locator("#observation-digest").fill(admissionDigest);await page.locator("#observation-query").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Hash:"));assert.match(await page.locator("#observation-result").textContent(),/MATCHING_DRAFT_PR/);
  await page.locator("#observation-kind").selectOption("editorial");
  assert.equal(await page.locator("#admission-export").isVisible(),false);await page.locator('[data-section="intro"]').click();
  await page.locator("#observation-digest").fill("e".repeat(64));await page.locator("#observation-query").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Hash:"));
  assert.equal(await page.locator("#observation-refer").evaluate(e=>e instanceof HTMLOptionElement&&e.disabled&&e.hasAttribute("disabled")),true);
  // Even a programmatic selection cannot activate the submission control.
  await page.locator("#observation-decision").evaluate(e=>{e.value="refer_for_review";e.dispatchEvent(new Event("change",{bubbles:true}));});
  await page.locator("#observation-reason").selectOption("verified_draft");
  assert.equal(await page.locator("#observation-record").isDisabled(),true);
  await page.locator("#observation-decision").selectOption("hold");await page.locator("#observation-reason").selectOption("ambiguous_effect");
  page.once("dialog",d=>d.dismiss());await page.locator("#observation-record").click();
  page.once("dialog",d=>d.accept());await page.locator("#observation-record").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Decisão registrada"));assert.equal(await page.locator("#observation-record").isDisabled(),true);
  await page.locator("#observation-digest").fill("f".repeat(64));await page.locator("#observation-query").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Decisão não disponível"));assert.equal(await page.locator("#observation-record").isDisabled(),true);
  await page.locator("#observation-kind").selectOption("admission");
  await page.locator("#observation-digest").fill("d".repeat(64));await page.locator("#observation-query").click();
  await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Hash:"));
  assert.match(await page.locator("#observation-result").textContent(),/NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT/);
  assert.equal(await page.locator("#observation-refer").evaluate(e=>e.disabled),true);
  await page.locator("#observation-decision").selectOption("escalate");await page.locator("#observation-reason").selectOption("investigation_required");
  page.once("dialog",d=>d.accept());await page.locator("#observation-record").click();
  await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Decisão registrada"));
  assert.match(await page.locator("#observation-result").textContent(),/escalate/);
  assert.equal(await page.locator("#total").textContent(),before);
  await page.locator("#observation-digest").fill("f".repeat(64));assert.equal(await page.locator("#observation-record").isDisabled(),true);
  // The remote effect exists in the in-memory Git model, but the writer loses its response.
  await field.fill("Simular perda de resposta.");await page.locator('#editor button[type="submit"]').click();await page.locator("#connected-prepare").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Digest:"));
  const lostDigest=(await page.locator("#connected-result").textContent()).match(/[a-f0-9]{64}/)[0];
  page.once("dialog",d=>d.accept());await page.locator("#connected-rehearse").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Ensaio registrado"));
  page.once("dialog",d=>d.accept());await page.locator("#simulation-submit").click();await page.waitForFunction(()=>document.getElementById("connected-result").textContent.includes("Submissão não confirmada"));
  assert.match(await page.locator("#connected-result").textContent(),new RegExp(lostDigest));assert.equal(await page.locator("#simulation-submit").isDisabled(),true);
  await page.locator("#observation-kind").selectOption("editorial");await page.locator("#observation-digest").fill(lostDigest);await page.locator("#observation-query").click();await page.waitForFunction(()=>document.getElementById("observation-result").textContent.includes("Hash:"));assert.match(await page.locator("#observation-result").textContent(),/MATCHING_DRAFT_PR/);
  page.once("dialog",d=>d.accept());await page.locator("#connected-disconnect").click();assert.equal(await field.count(),0);assert.equal(await page.locator("#connected-work").isVisible(),false);
  await page.locator("#connected-token").fill("wrong.fixture.token");await page.locator("#connected-load").click();await page.waitForFunction(()=>document.getElementById("connected-status").textContent==="Sessão inválida. Dados e rascunhos removidos da interface.");assert.equal(await page.locator("#connected-work").isVisible(),false);
  assert.deepEqual(posts,[origin+"/api/admin/snapshot",origin+"/api/admin/prepare",origin+"/api/admin/rehearse",origin+"/api/admin/submit",origin+"/api/admin/reconcile",origin+"/api/admin/decision/preview",origin+"/api/admin/decision/record",origin+"/api/admin/admission/prepare",origin+"/api/admin/admission/submit",origin+"/api/admin/admission/reconcile",origin+"/api/admin/admission/decision/preview",origin+"/api/admin/reconcile",origin+"/api/admin/decision/preview",origin+"/api/admin/decision/record",origin+"/api/admin/reconcile",origin+"/api/admin/admission/reconcile",origin+"/api/admin/admission/decision/preview",origin+"/api/admin/admission/decision/record",origin+"/api/admin/prepare",origin+"/api/admin/rehearse",origin+"/api/admin/submit",origin+"/api/admin/reconcile",origin+"/api/admin/decision/preview",origin+"/api/admin/snapshot"]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log("CONNECTED_BROWSER: load, edit, prepare, rehearse, admission, editorial and admission observation/decision, disconnect, denied session; 0 external requests; 0 JS errors");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
