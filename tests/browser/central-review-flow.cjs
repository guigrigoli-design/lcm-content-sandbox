"use strict";
const assert=require("node:assert/strict");
module.exports=async browser=>{
 await require("../integration/central-restart.cjs")();
 const s=await require("../integration/central-demo-local.cjs").demo({review:true});
 const ctx=await browser.newContext({hasTouch:true,viewport:{width:1280,height:800}});
 try{
  const p=await ctx.newPage(),errors=[];
  p.setDefaultTimeout(7500);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("request",r=>{if(new URL(r.url()).origin!==s.origin||r.url().includes(s.keys.reviewer))errors.push("unexpected URL");});
  const click=id=>p.locator("#"+id).tap();
  const login=async role=>{await p.fill("#key",s.keys[role]);await p.press("#key","Enter");await p.locator("#cards strong").first().waitFor();};
  const text=(sel,value)=>p.locator(sel).filter({hasText:value}).first().waitFor();
  const counts=async values=>{await p.locator("#cards strong").first().waitFor();assert.deepEqual(await p.locator("#cards strong").allTextContents(),values);};
  await p.goto(s.origin);await login("author");assert(await p.locator("#checking").isHidden());
  await click("logout");await login("reviewer");await counts(["3","0","0"]);
  await p.locator("#section").press("Enter");await text("article","Laboratório");
  for(const [width,height] of [[1440,900],[1280,800],[768,1024],[430,900],[390,844],[844,390],[360,740]]){
   await p.setViewportSize({width,height});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  s.state.lose=true;s.state.hidden=true;
  await p.getByRole("radio",{name:"Aprovar"}).check();
  await p.locator("#reason").selectOption("verified_content");
  await p.getByRole("button",{name:"Revisar decisão"}).press("Enter");
  await click("confirm");await text("#heading","Confirmação pendente");
  await click("home");await counts(["2","1","0"]);
  await click("checking");await text("#heading","Confirmação pendente");
  s.state.hidden=false;
  await p.getByRole("button",{name:"Consultar comprovante"}).tap();await text("#heading","Aprovada");
  await click("home");await counts(["2","0","1"]);
  await click("history");await text("#heading","Aprovada");
  assert.equal(await p.locator("#reason").count(),0);
  assert.equal(s.state.receipts.size,1);
  s.state.items[0].revoked=true;
  await click("refresh");await text("#heading","Nenhuma decisão confirmada");
  assert.equal(await p.locator(".receipt").count(),0);
  await click("logout");await p.locator("#access").waitFor();
  assert.equal(await p.locator("#review-panel").count(),0);
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  const html=require("../integration/export-central-review.cjs").exportCentral();
  await p.route(s.origin+"/exercise",r=>r.fulfill({contentType:"text/html; charset=utf-8",body:html}));
  await p.goto(s.origin+"/exercise");await counts(["3","0","0"]);
  await click("section");await text("article","Laboratório");await p.locator("#lost").check();
  await p.getByRole("radio",{name:"Devolver"}).check();
  await p.locator("#reason").selectOption("changes_required");
  await p.getByRole("button",{name:"Revisar decisão"}).tap();await click("confirm");
  await text("#heading","Confirmação pendente");await click("home");await counts(["2","1","0"]);
  await p.locator("#lost").uncheck();await click("history");await text("#heading","Devolvida");
  assert.deepEqual(errors,[]);
  console.log("CENTRAL_REVIEW_OK: 7 viewport combinations, author/reviewer, unresolved, confirmed and revoked");
 }finally{await ctx.close();await s.close();}
};
