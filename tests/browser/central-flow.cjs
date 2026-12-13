"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/central-demo-local.cjs");
module.exports=async browser=>{
  const server=await demo(),contexts=[],errors=[];
  async function open(role,title,width){
    const ctx=await browser.newContext({hasTouch:true,viewport:{width,height:840}});contexts.push(ctx);
    await ctx.route("**/*",r=>{
      if(r.request().url().startsWith(server.origin+"/"))return r.continue();
      errors.push("external");return r.abort();
    });
    const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on("pageerror",()=>errors.push("page"));
    await p.goto(server.origin);await p.fill("#key",server.keys[role]);await p.press("#key","Enter");
    await p.locator("#section").filter({hasText:title}).waitFor();
    assert.equal(await p.locator("nav button").count(),4);
    assert.equal(await p.locator("#cards button").count(),2);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    return p;
  }
  async function act(p,name,result){
    await p.tap("#section");await p.locator("#items button").first().tap();
    await p.waitForSelector("#agree");assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.check("#agree");p.once("dialog",d=>d.accept());
    await p.getByRole("button",{name,exact:true}).press("Enter");
    await p.locator("#message").filter({hasText:result}).waitFor();
  }
  try{
    const a=await open("author","Minhas propostas",360),r=await open("reviewer","Propostas para revisão",430);
    const e=await open("executor","Execuções autorizadas",768),c=await open("reconciler","Reconciliações",390);
    const g=await open("manager","Gestão de responsáveis",1440);
    await act(a,"Enviar para revisão","Em revisão");
    await act(r,"Aprovar conteúdo conferido","Aprovada");
    await a.click("#history");await a.locator("#items").filter({hasText:"Aprovada"}).waitFor();
    await act(e,"Simular alterações","Simulação concluída");
    await act(c,"Interrupção confirmada","Reconciliação registrada");
    await e.click("#history");await e.locator("#items").filter({hasText:"Reconciliação registrada"}).waitFor();
    assert.equal(await e.locator("#items article").count(),2);
    assert.equal(await e.locator("#items button").count(),0);
    await g.click("#section");await g.waitForSelector("#person");
    await g.selectOption("#person",{index:4});await g.selectOption("#role","approve");
    await g.selectOption("#path","data_events.json");
    await g.fill("#ends",new Date(Date.now()+3600000).toISOString().slice(0,16));
    await g.click("#assign button");await g.check("#agree");g.once("dialog",d=>d.accept());
    await g.getByRole("button",{name:"Confirmar designação"}).click();
    await g.locator("#message").filter({hasText:"Operação registrada"}).waitFor();
    await g.setViewportSize({width:1280,height:800});await g.click("#history");
    await g.locator("#title").filter({hasText:"Histórico administrativo"}).waitFor();
    assert.equal(await g.locator("#items article").count(),7);
    await a.click("#logout");await a.waitForSelector("#key");assert.equal(await a.locator("#items").textContent(),"");
    await a.fill("#key",server.keys.author);await a.press("#key","Enter");
    await a.locator("#message").filter({hasText:"Não foi possível confirmar"}).waitFor();
    assert(await a.isHidden("#central"));
    await e.click("#home");await e.locator("#cards button").first().waitFor();
    for(const p of [a,r,e,c,g])assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(errors,[]);
    console.log("CENTRAL_UI_OK: five profiles, shared simulation, scoped history, governance, logout, touch and keyboard");
  }finally{for(const ctx of contexts)await ctx.close();await server.close();}
};
