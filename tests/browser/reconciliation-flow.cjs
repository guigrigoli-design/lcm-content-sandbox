"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/reconciliation-demo-local.cjs");
module.exports=async browser=>{
  const {executor,reviewer,close}=await demo(),contexts=[],errors=[];
  async function open(server){
    const ctx=await browser.newContext({hasTouch:true});contexts.push(ctx);
    await ctx.route("**/*",r=>{
      if(r.request().url().startsWith(server.origin+"/"))return r.continue();
      errors.push("external");return r.abort();
    });
    const page=await ctx.newPage();page.setDefaultTimeout(7000);
    page.on("pageerror",()=>errors.push("page"));
    await page.goto(server.origin);
    await page.fill("#key",server.key);await page.press("#key","Enter");
    await page.locator("#queue button").nth(1).waitFor();
    return page;
  }
  try{
    const e=await open(executor),r=await open(reviewer);
    await e.locator("#summary").filter({hasText:"1 com falha"}).filter({hasText:"1 interrompida"}).waitFor();
    const item=i=>r.locator("#queue button").nth(i);
    await item(0).click();await r.waitForSelector("#agree");
    assert.equal(await r.locator("#history li").count(),3);
    for(const width of [1440,1280,768,430,390,360]){
      await r.setViewportSize({width,height:800});
      assert(await r.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert(await r.isDisabled("#record"));
    await r.tap('[value="INTERRUPTION_CONFIRMED"]');await r.tap("#agree");
    r.once("dialog",d=>d.dismiss());await r.tap("#record");
    await r.waitForSelector("#record:disabled");
    await r.check("#agree");r.once("dialog",d=>d.accept());await r.press("#record","Enter");
    await r.locator("#result").filter({hasText:"Interrupção confirmada"}).waitFor();
    assert(await r.isHidden("#actions"));
    await item(1).click();await r.waitForSelector("#agree");
    assert.equal(await r.locator("#history li").count(),4);
    await r.check('[value="FAILURE_CONFIRMED"]');await r.check("#agree");
    r.once("dialog",d=>d.accept());await r.click("#record");
    await r.locator("#result").filter({hasText:"Falha confirmada"}).waitFor();
    await r.click("#refresh");await r.locator("#summary").filter({hasText:"Registradas · 2"}).waitFor();
    await item(0).click();await r.locator("#result").filter({hasText:"Interrupção confirmada"}).waitFor();
    assert(await r.isHidden("#actions"));
    await e.click("#refresh");await e.locator("#summary").filter({hasText:"2 reconciliadas"}).waitFor();
    await e.locator("#queue button").first().click();
    await e.locator("#message").filter({hasText:"Repetição bloqueada"}).waitFor();
    assert(await e.isHidden("#simulate"));
    await r.click("#logout");await r.waitForSelector("#key");
    assert.equal(await r.locator("#history li").count(),0);
    assert.equal(await r.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(errors,[]);
    console.log("RECONCILIATION_UI_OK: two isolated sessions, interruption, failure, refresh, no replay, touch, keyboard and six widths");
  }finally{for(const ctx of contexts)await ctx.close();await close();}
};
