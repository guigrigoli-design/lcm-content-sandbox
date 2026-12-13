"use strict";
const assert=require("node:assert/strict");
const {serveExecutor}=require("../../tools/admin-center/serve-executor-local.cjs");
module.exports=async function executorFlow(browser,config,expected,permission) {
  const server=await serveExecutor(config);
  const ctx=await browser.newContext({viewport:{width:1280,height:800}});
  const errors=[];
  try {
    await ctx.route("**/*",route=>{
      if(!route.request().url().startsWith(server.origin+"/")){errors.push("external");return route.abort();}
      return route.continue();
    });
    const page=await ctx.newPage(),$=id=>page.locator("#"+id);
    page.setDefaultTimeout(6000);
    page.on("pageerror",()=>errors.push("page"));
    await page.goto(server.origin);
    const login=async key=>{await $("key").fill(key);await $("key").press("Enter");};
    await login("invalid");await page.getByText(/Não foi possível confirmar/).waitFor();
    assert(await $("workspace").isHidden());
    await login(server.key);
    const item=page.locator("#queue button").first();
    await item.waitFor();
    assert(await item.isDisabled());
    permission(true);
    await $("refresh").click();
    await page.locator("#queue button:enabled").first().click();
    await $("agree").waitFor();
    assert((await $("changes").textContent()).includes(expected));
    assert((await $("meta").textContent()).includes("Autoria"));
    assert((await $("meta").textContent()).includes("Revisão"));
    assert(await $("simulate").isDisabled());
    for(const width of [1440,1280,768,430,390,360]){
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert(await $("simulate").isVisible());
    }
    await $("agree").check();
    page.once("dialog",d=>d.dismiss());
    await $("simulate").click();
    await page.waitForFunction(()=>document.getElementById("simulate").disabled);
    assert.equal(await page.locator("#history li").count(),0);
    await $("agree").check();
    permission(false);
    page.once("dialog",d=>d.accept());
    await $("simulate").click();
    await page.getByText(/Não foi possível confirmar/).waitFor();
    assert(await $("actions").isHidden());
    permission(true);
    await $("refresh").click();await item.click();
    await $("agree").waitFor();
    await $("agree").focus();await page.keyboard.press("Space");
    await page.locator("#simulate:enabled").waitFor();
    await $("simulate").focus();
    page.once("dialog",d=>d.accept());
    await page.keyboard.press("Enter");
    await page.getByText(/Repetição bloqueada/).waitFor();
    assert.equal(await page.locator("#history li").count(),10);
    assert(await $("simulate").isHidden());
    await $("refresh").click();await item.click();
    await page.locator("#history li").last().waitFor();
    assert(await $("simulate").isHidden());
    await $("logout").click();await $("key").waitFor();
    assert.equal(await $("changes").textContent(),"");
    assert.equal(await $("queue").textContent(),"");
    await login(server.key);await page.getByText(/Não foi possível confirmar/).waitFor();
    assert(await $("workspace").isHidden());
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(errors,[]);
    console.log("EXECUTOR_UI_OK: review, authorization loss, confirmation, history, logout, keyboard and six widths");
  } finally {await ctx.close();await server.close();}
};
