"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{spawn}=require("node:child_process"),{once}=require("node:events");
(async()=>{
 const origin="http://127.0.0.1:4191",pg=process.argv.includes("--pg-ci");let server,browser;
 async function start(){server=spawn(process.execPath,["tools/admin-center/serve-institutional-local.cjs","--polished-ui","--draft-ui",...(pg?["--draft-pg-ci"]:[])],{stdio:"inherit"});for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)return;}catch{}if(server.exitCode!==null)throw Error("server exited");await new Promise(r=>setTimeout(r,100));}throw Error("server not ready");}
 async function stop(){if(server&&server.exitCode===null&&server.signalCode===null){const done=once(server,"exit");server.kill();await done;}server=null;}
 try{
  await start();browser=await chromium.launch({headless:true});const context=await browser.newContext(),errors=[];
  await context.route("**/*",r=>{assert(r.request().url().startsWith(origin+"/"));return r.continue();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin);
  const $=id=>page.locator("#"+id),nav=s=>page.locator('[data-section="'+s+'"]').click(),field=page.locator('[data-field="title"][data-language="pt"]'),wait=(id,s)=>page.waitForFunction(([id,s])=>document.getElementById(id).textContent.includes(s),[id,s]);
  async function login(){await $("fixture-admin").click();await $("fixture-mfa").click();await $("connected-load").click();await page.locator('[data-field="intro"][data-language="pt"]').waitFor();}
  await login();const total=await $("total").textContent();
  await nav("news");const original=await field.inputValue();await field.fill("Synthetic restart draft");await page.locator('#editor button[type="submit"]').click();await $("draft-save").click();await wait("draft-status","versão 1");page.once("dialog",d=>d.accept());await $("reset-all").click();
  await nav("ic.students");await $("admission-domain").selectOption("2");for(const [l,v] of [["pt","Pesquisador"],["en","Researcher"],["es","Investigador"]])await $("admission-"+l).fill(v);await $("admission-photo").selectOption({index:1});
  await $("adm-save").click();await wait("adm-status","versão 1");await $("admission-domain").selectOption("3");await $("adm-save").click();await wait("adm-status","versão 2");assert.equal(await $("total").textContent(),total);
  await $("fixture-logout").click();await $("institutional-admin").waitFor({state:"hidden"});assert.equal(await $("adm-status").textContent(),"");
  if(pg){await stop();await start();}
  await page.reload();await login();await $("draft-list").click();await wait("draft-status","rascunho(s)");const editorial=await $("draft-choice").locator("option").allTextContents();const e=editorial.findIndex(t=>t.includes("data_news.json")&&t.includes("versão 1"));assert(e>0);await $("draft-choice").selectOption({index:e});await $("draft-load").click();await wait("draft-status","recuperado");assert.equal(await field.inputValue(),"Synthetic restart draft");page.once("dialog",d=>d.accept());await $("reset-all").click();await nav("news");assert.equal(await field.inputValue(),original);
  await nav("ic.students");await $("adm-list").click();await wait("adm-status","proposta(s)");const opts=await $("adm-choice").locator("option").allTextContents();const a=opts.findIndex(t=>t.includes("versão 2")&&!t.includes("desatualizada"));assert(a>0);await $("adm-choice").selectOption({index:a});await $("adm-load").click();await wait("adm-status","recuperada — versão 2");assert.equal(await $("admission-domain").inputValue(),"3");assert.equal(await $("admission-pt").inputValue(),"Pesquisador");assert.equal(await $("total").textContent(),total);
  await $("fixture-logout").click();await $("institutional-admin").waitFor({state:"hidden"});assert.equal(await $("adm-choice").locator("option").count(),1);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log(pg?"DRAFTS_BROWSER_POSTGRES_RESTART_OK":"DRAFTS_BROWSER_FIXTURE_OK");
 }finally{if(browser)await browser.close();await stop();}
})().catch(e=>{console.error(e);process.exitCode=1;});
