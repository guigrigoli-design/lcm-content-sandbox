"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/authenticated-http-demo.cjs");
module.exports=async browser=>{
 const s=await demo(),ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 try{
  const p=await ctx.newPage(),errors=[],calls=[];
  p.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",r=>{
   assert.equal(new URL(r.request().url()).origin,s.origin);
   if(r.request().method()==="POST")calls.push(r.request().postDataJSON().action);
   return r.continue();
  });
  await p.goto(s.origin);await p.fill("#key",s.key);await p.press("#key","Enter");
  await p.locator("article").first().waitFor();
  assert.equal(await p.locator("#key").inputValue(),"");
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.getByRole("radio",{name:"Aprovar"}).check();await p.selectOption("#reason","verified_content");
  await p.getByRole("button",{name:"Revisar decisão"}).tap();await p.locator("dialog[open]").waitFor();
  s.state.lose=true;s.state.hidden=true;
  await p.getByRole("button",{name:"Confirmar decisão",exact:true}).tap();
  await p.locator("#heading").filter({hasText:"Confirmação pendente"}).waitFor();
  assert.equal(s.state.receipts.size,1);
  await p.getByRole("button",{name:"Consultar comprovante"}).tap();
  await p.locator(".notice").filter({hasText:"registro visível"}).waitFor();
  s.state.hidden=false;
  await p.getByRole("button",{name:"Consultar comprovante"}).tap();
  await p.locator("#heading").filter({hasText:"Aprovada"}).waitFor();
  assert.equal(calls.filter(x=>x==="write").length,1);
  for(const width of [360,768,1440]){await p.setViewportSize({width,height:850});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  const logout=p.waitForResponse(r=>r.url()===s.origin+"/console"&&r.request().postDataJSON()?.action==="logout");
  await p.getByRole("button",{name:"Encerrar sessão"}).tap();assert.equal((await logout).status(),200);
  await p.locator("#login").waitFor();
  assert.equal(await p.locator("#detail").textContent(),"");
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(errors,[]);
  console.log("AUTHENTICATED_HTTP_UI_OK: loopback browser, one decision, receipt recovery, logout and four widths");
 }finally{await ctx.close();await s.close();}
};
