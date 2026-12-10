"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),{spawn}=require("node:child_process");
(async()=>{
 const server=spawn(process.execPath,["tools/admin-center/serve.cjs"],{stdio:"inherit"});
 let browser,passed=0;
 try{
  for(let i=0;i<50;i++){try{if((await fetch("http://127.0.0.1:4189/")).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[],external=[];
  await context.route("**/*",route=>{const url=route.request().url();if(url.startsWith("http://127.0.0.1:4189/"))return route.continue();external.push(url);return route.abort();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  const nav=id=>page.locator('[data-section="'+id+'"]').click();
  const field=(key,lang)=>page.locator('[data-field="'+key+'"]'+(lang?'[data-language="'+lang+'"]':''));
  const apply=()=>page.locator('#editor button[type="submit"]').click();
  const check=async(name,fn)=>{await fn();passed++;console.log("PASS "+name);};
  await page.goto("http://127.0.0.1:4189/");
  await check("initial screen and all navigation destinations",async()=>{
   for(const id of ["news","events","researchers","coordinators","emeriti","domains_info","publications","theses","ic.coords","ic.docs","ic.students","governance","intro"]){await nav(id);assert.equal(await page.locator('[data-section="'+id+'"]').getAttribute("aria-current"),"true");}
  });
  await check("trilingual intro and preserved drafts",async()=>{
   const en=await field("intro","en").inputValue(),es=await field("intro","es").inputValue();
   await field("intro","pt").fill("Primeiro parágrafo.\n\nSegundo parágrafo.");await apply();
   await nav("researchers");await nav("intro");
   assert.equal(await field("intro","pt").inputValue(),"Primeiro parágrafo.\n\nSegundo parágrafo.");
   assert.equal(await field("intro","en").inputValue(),en);assert.equal(await field("intro","es").inputValue(),es);
   await page.locator("#language").selectOption("en");assert.equal(await page.locator("#preview p").textContent(),en);
  });
  await check("cancel navigation preserves unapplied input",async()=>{
   await field("intro","pt").fill("Alteração ainda não aplicada");page.once("dialog",d=>d.dismiss());await nav("researchers");
   assert.equal(await field("intro","pt").inputValue(),"Alteração ainda não aplicada");
   assert.equal(await page.locator("#export").isDisabled(),true);
   page.once("dialog",d=>d.accept());await nav("researchers");
  });
  await check("researcher reassignment updates inventory and filters",async()=>{
   await field("domain_id").selectOption("3");await apply();
   assert.match(await page.locator("#inventory li").nth(2).textContent(),/1 pesquisadores/);
   await page.locator("#domain-filter").selectOption("3");assert.equal(await page.locator("#records button").count(),1);
   await page.locator("#domain-filter").selectOption("");
   await page.locator("#new").click();assert.equal(await field("domain_id").inputValue(),"");
   await page.locator("#records button").first().click();
  });
  await check("publication filters and historical downloads",async()=>{
   await nav("publications");const year=await field("year").inputValue();
   const count=await page.locator("#fields").textContent();
   await field("title").fill("Título sintético alterado");await apply();
   assert.match(await page.locator("#fields").textContent(),/Downloads históricos:/);
   assert.match(count,/Downloads históricos:/);
   await page.locator("#year-filter").fill(year);assert.ok(await page.locator("#records button").count()>0);
   await page.locator("#year-filter").fill("1901");assert.equal(await page.locator("#records button").count(),0);
  });
  await check("domain preview uses selected language and immutable identity",async()=>{
   await nav("domains_info");await page.locator("#language").selectOption("en");
   assert.match(await page.locator("#preview h3").textContent(),/Science, Technology and Innovation/);
   assert.equal(await page.locator("#new").isVisible(),false);assert.equal(await field("id").count(),0);
  });
  await check("IC invalid date rejected without overwriting draft",async()=>{
   await nav("ic.docs");const date=await field("date").inputValue();
   await field("date").fill("2025-02-30");await apply();assert.match(await page.locator("#status").textContent(),/inválido/);
   page.once("dialog",d=>d.accept());await nav("ic.students");await nav("ic.docs");assert.equal(await field("date").inputValue(),date);
  });
  await check("IC student has no domain field or domain filter",async()=>{
   await nav("ic.students");assert.equal(await field("domain_id").count(),0);assert.equal(await page.locator("#domain-filter-wrap").isVisible(),false);
   await field("name").fill("Aluno sintético revisado");await apply();assert.match(await page.locator("#status").textContent(),/aplicada/);
  });
  await check("news and events edit drafts with translated preview",async()=>{
   await nav("news");assert.equal(await page.locator("#editor-wrap").isVisible(),true);
   await page.locator("#language").selectOption("en");assert.match(await page.locator("#preview h3").textContent(),/Synthetic test news/);
   await field("title","pt").fill("Notícia revisada");await apply();
   await nav("events");assert.equal(await page.locator("#new").isVisible(),true);
   await field("active").selectOption("false");await apply();
   assert.match(await page.locator("#preview").textContent(),/Inativo/);
   await page.locator("#new").click();assert.equal(await field("active").inputValue(),"false");
  });
  await check("consolidated JSON download has no write authority",async()=>{
   await nav("governance");const wait=page.waitForEvent("download");await page.locator("#export").click();const download=await wait;
   const report=JSON.parse(await fs.readFile(await download.path(),"utf8"));
   assert.equal(report.writeEnabled,false);assert.equal(report.requiresHumanReview,true);
   for(const s of ["intro","researchers","publications","news","events"])assert.ok(report.proposedSections[s]);
   for(const k of ["path","baseSha","content","token","approval"])assert.equal(Object.hasOwn(report,k),false);
  });
  await check("section reset and global reset",async()=>{
   await nav("researchers");page.once("dialog",d=>d.accept());await page.locator("#reset").click();
   assert.match(await page.locator("#inventory li").nth(2).textContent(),/0 pesquisadores/);
   page.once("dialog",d=>d.accept());await page.locator("#reset-all").click();assert.equal(await page.locator("#export").isDisabled(),true);
  });
  await check("keyboard and mobile layout smoke test",async()=>{
   assert.equal(await page.evaluate(()=>document.activeElement.id),"section-name","focus after global reset");
   await page.keyboard.press("Tab");assert.equal(await page.evaluate(()=>document.activeElement.dataset.field),"intro","first editable field after heading");
   await page.locator('[data-section="researchers"]').focus();await page.keyboard.press("Enter");
   assert.equal(await page.evaluate(()=>document.activeElement.id),"section-name","keyboard navigation transfers focus");
   await page.keyboard.press("Tab");assert.equal(await page.evaluate(()=>document.activeElement.id),"query","next focus is search");
   await page.setViewportSize({width:390,height:844});
   for(const id of ["intro","researchers","publications","domains_info","ic.students"]){
    await nav(id);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"horizontal overflow "+id);
    assert.equal(await page.locator("#fields input:not([type=hidden]),#fields select,#fields textarea").evaluateAll(els=>els.every(e=>e.labels?.length>0)),true);
   }
  });
  await check("IC admission preview and export never change either register",async()=>{
   await nav("ic.students");assert.equal(await page.locator("#admission-wrap").isVisible(),true);
   assert.equal(await page.locator("#admission-domain").inputValue(),"");assert.equal(await page.locator("#admission-export").isDisabled(),true);
   const before=await page.locator("#total").textContent();
   await page.locator("#admission-domain").selectOption("2");
   for(const [l,v] of [["pt","Pesquisador"],["en","Researcher"],["es","Investigador"]])await page.locator("#admission-"+l).fill(v);
   await page.locator("#admission-photo").selectOption({index:1});await page.locator("#admission-form button").click();
   assert.match(await page.locator("#admission-result").textContent(),/Proposta sintética/);assert.equal(await page.locator("#total").textContent(),before);
   const wait=page.waitForEvent("download");await page.locator("#admission-export").click();const d=await wait;const report=JSON.parse(await fs.readFile(await d.path(),"utf8"));
   assert.equal(report.kind,"ic-admission-browser-preview-v1");assert.equal(report.writeEnabled,false);assert.equal(Object.keys(report.proposedFiles).length,2);assert.equal(report.proposedFiles["data_researchers.json"].at(-1).domain_id,2);
   await page.locator("#admission-domain").selectOption("3");assert.equal(await page.locator("#admission-export").isDisabled(),true);
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log("BROWSER_RESULT "+passed+"/13; JS errors 0; external requests 0");
 }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});