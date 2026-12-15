"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process"),{once}=require("node:events");
(async()=>{
 const origin="http://127.0.0.1:4191",server=spawn(process.execPath,["tools/admin-center/serve-institutional-local.cjs","--polished-ui","--draft-ui","--draft-pg-ci","--review-ui"],{stdio:"inherit"});let browser;
 try{
  let ready=false;for(let i=0;i<80;i++){try{if((await fetch(origin)).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,100));}assert(ready);
  browser=await chromium.launch({headless:true});const ctx=await browser.newContext(),errors=[],calls=[];
  await ctx.route("**/*",r=>{assert(r.request().url().startsWith(origin+"/"));if(r.request().method()==="POST")calls.push(new URL(r.request().url()).pathname);return r.continue();});
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin);
  // Log only bounded protocol outcomes, never tokens, proposal content or identities.
  page.on("response",async response=>{
    const route=new URL(response.url()).pathname;
    if(!/^\/api\/admin\/review-(queue|decisions)\/(submit|list|inspect|preview|record|status)$/.test(route))return;
    const body=await response.json().catch(()=>null);
    const code=body?.data?.status??body?.error;
    const known=["submitted","listed","found","recorded","duplicate","not_found","conflict","reviewer_required","FORBIDDEN","INVALID_REQUEST","INVALID_DRAFT","STALE_BASE","STALE_EVIDENCE","SERVICE_UNCONFIRMED","DECISION_UNCONFIRMED"];
    console.log("REVIEW_PROTOCOL",route,response.status(),known.includes(code)?code:"other");
  });
  const $=id=>page.locator("#"+id),wait=(id,s)=>page.waitForFunction(([id,s])=>document.getElementById(id).textContent.includes(s),[id,s]);
  const login=async who=>{await $("fixture-"+who).click();await $("fixture-mfa").click();await $("connected-load").click();await page.locator('[data-field="intro"][data-language="pt"]').waitFor();};
  const logout=async()=>{await $("fixture-logout").click();await $("institutional-admin").waitFor({state:"hidden"});assert.equal(await $("queue-content").textContent(),"");assert.equal(await $("queue-choice").locator("option").count(),1);};
  const accept=async id=>{page.once("dialog",d=>d.accept());await $(id).click();};
  const selectMatching=async(id,pred)=>{const opts=await $(id).locator("option").allTextContents(),i=opts.findIndex(pred);assert(i>0);await $(id).selectOption({index:i});return $(id).inputValue();};
  await login("admin");const total=await $("total").textContent();await page.locator('[data-section="news"]').click();
  await page.locator('[data-field="title"][data-language="pt"]').fill("Synthetic review UI news");await page.locator('#editor button[type="submit"]').click();await $("draft-save").click();await wait("draft-status","versão 1");await accept("reset-all");
  async function submit(kind,match,expected){
   await $("queue-kind").selectOption(kind);await $("queue-drafts").click();await wait("queue-status","rascunho(s)");await selectMatching("queue-draft",match);assert(await $("queue-submit").isDisabled());await $("queue-preview").click();await wait("queue-status","Versão conferida");assert.match(await $("queue-content").textContent(),expected);await accept("queue-submit");await wait("queue-status","Proposta submetida");
  }
  await submit("editorial",t=>t.includes("data_news.json"),/Synthetic review UI news/);
  await $("queue-list").click();await wait("queue-status","proposta(s)");
  const editorial=await selectMatching("queue-choice",t=>t.includes("Enviada · Editorial")&&!t.includes("desatualizada"));
  await page.locator('[data-section="events"]').click();
  await page.locator('[data-field="title"][data-language="pt"]').fill("Synthetic approved event");
  await page.locator('#editor button[type="submit"]').click();await $("draft-save").click();
  await wait("draft-status","versão 1");await accept("reset-all");
  await submit("editorial",t=>t.includes("data_events.json"),/Synthetic approved event/);
  await page.locator('[data-section="ic.students"]').click();await $("admission-domain").selectOption("2");for(const [l,v] of [["pt","Pesquisador"],["en","Researcher"],["es","Investigador"]])await $("admission-"+l).fill(v);await $("admission-photo").selectOption({index:1});await $("adm-save").click();await wait("adm-status","versão 1");await submit("admission",t=>t.includes("Admissão"),/"domain_id": 2/);
  await $("queue-list").click();await wait("queue-status","proposta(s)");const event=await $("queue-choice").locator("option").evaluateAll((options,other)=>options.find(o=>o.value!==other && o.textContent.includes("Enviada · Editorial")&&!o.textContent.includes("desatualizada"))?.value,editorial);
  assert(event && event!==editorial);await $("queue-choice").selectOption(editorial);await $("queue-inspect").click();await wait("queue-status","Proposta inspecionada");assert(await $("queue-decision").isDisabled());
  const admission=await selectMatching("queue-choice",t=>t.includes("Enviada · Admissão")&&!t.includes("desatualizada"));await logout();await login("reviewer");await $("queue-list").click();await wait("queue-status","proposta(s)");
  async function decide(id,decision,reason,expected){await $("queue-choice").selectOption(id);await $("queue-inspect").click();await wait("queue-status","Proposta inspecionada");assert(!(await $("queue-decision").isDisabled()));assert.match(await $("queue-content").textContent(),expected);await $("queue-decision").selectOption(decision);await $("queue-reason").selectOption(reason);await accept("queue-record");await wait("queue-status","Decisão registrada");assert(await $("queue-decision").isDisabled());}
  await decide(editorial,"approve","verified_content",/Synthetic review UI news/);await decide(event,"approve","verified_content",/Synthetic approved event/);await decide(admission,"return","changes_required",/"domain_id": 2/);assert.equal(await $("total").textContent(),total);
  await require("../integration/editorial-simulation-ci.cjs")(editorial,admission,browser,event);
  await logout();
  await login("admin");await $("queue-list").click();await wait("queue-status","proposta(s)");for(const [id,result] of [[editorial,"Aprovada"],[event,"Aprovada"],[admission,"Devolvida"]]){await $("queue-choice").selectOption(id);await $("queue-inspect").click();await wait("queue-status","Proposta inspecionada");assert.match(await $("queue-detail").textContent(),new RegExp(result));assert(await $("queue-decision").isDisabled());}
  assert.equal(await $("total").textContent(),total);await logout();assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(calls.filter(x=>x==="/api/admin/review-decisions/record").length,3);assert(!calls.some(x=>/\/execute$|\/admission\/submit$|\/api\/admin\/submit$/.test(x)));
  await require("./reconciliation-flow.cjs")(browser);
  await require("./governance-flow.cjs")(browser);
  await require("./central-flow.cjs")(browser);
  await require("./received-flow.cjs")(browser);
  await require("./supervision-flow.cjs")(browser);
  await require("./unified-central-flow.cjs")(browser);
  await require("./authenticated-http-flow.cjs")(browser);
  await require("./persistent-http-flow.cjs")(browser);
  await require("./central-pg-flow.cjs")(browser,async()=>{
    await login("admin");await $("queue-list").click();await wait("queue-status","proposta(s)");
    const id=await $("queue-choice").locator("option").evaluateAll((opts,known)=>opts.find(o=>o.value&&!known.includes(o.value)&&o.textContent.includes("Enviada · Editorial")&&!o.textContent.includes("desatualizada"))?.value,[editorial,event]);
    assert(id);await $("queue-choice").selectOption(id);await $("queue-inspect").click();await wait("queue-status","Proposta inspecionada");
    assert.match(await $("queue-content").textContent(),/Encontro de pesquisa atualizado/);
    assert.match(await $("queue-detail").textContent(),/Aprovada/);
    assert.equal(await $("total").textContent(),total);await logout();assert.deepEqual(errors,[]);return id;
  });
  console.log("REVIEW_UI_POSTGRES: author submit, distinct reviewer approve/return, author consultation, unchanged catalogs, logout");
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const done=once(server,"exit");server.kill();await done;}}
})().catch(e=>{console.error(e);process.exitCode=1;});
