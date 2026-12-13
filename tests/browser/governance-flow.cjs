"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/governance-demo-local.cjs");
module.exports=async browser=>{
  const server=await demo(),ctx=await browser.newContext({hasTouch:true}),errors=[];
  try{
    await ctx.route("**/*",r=>{
      if(r.request().url().startsWith(server.origin+"/"))return r.continue();
      errors.push("external");return r.abort();
    });
    const page=await ctx.newPage();page.setDefaultTimeout(7000);
    page.on("pageerror",()=>errors.push("page"));
    const $=id=>page.locator("#"+id),wait=text=>$("message").filter({hasText:text}).waitFor();
    await page.goto(server.origin);
    await $("key").fill(server.key);await $("key").press("Enter");
    await wait("Histórico atualizado");
    const rows=page.locator("#records article");
    assert.equal(await rows.count(),3);
    const time=n=>new Date(Date.now()+n*60000).toISOString().slice(0,16);
    async function fill(path){
      await $("person").selectOption({index:1});await $("role").selectOption("simulate");
      await $("path").selectOption(path);await $("ends").fill(time(30));
    }
    const submit=page.locator("#assign button");
    await fill("data_news.json");await submit.click();await wait("Conflito de vigência");
    assert(await $("actions").isHidden());
    await fill("data_events.json");await $("starts").fill(time(10));await submit.click();
    await $("confirm").waitFor();
    for(const width of [1440,1280,768,430,390,360]){
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await $("cancel").tap();await wait("Operação cancelada");
    assert.equal(await rows.count(),3);
    await fill("data_events.json");await $("starts").fill(time(10));await submit.tap();
    await $("confirm").waitFor();await $("confirm").press("Enter");
    await wait("Designação registrada");assert.equal(await rows.count(),4);
    assert.match(await rows.first().textContent(),/Agendada/);
    await rows.first().locator("button").tap();await $("confirm").tap();await wait("Revogação registrada");
    await $("refresh").click();await wait("Histórico atualizado");
    assert.match(await rows.first().textContent(),/Revogada/);
    assert.equal(await rows.first().locator("button").count(),0);
    await $("logout").click();await $("key").waitFor();
    assert.equal(await rows.count(),0);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(errors,[]);
    console.log("GOVERNANCE_UI_OK: conflict, cancellation, appointment, revocation, history, logout, six widths, touch and keyboard");
  }finally{await ctx.close();await server.close();}
};
