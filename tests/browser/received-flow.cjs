"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/reviewer-local.cjs");
module.exports=async browser=>{
 await require("./central-review-flow.cjs")(browser);
 const s=await demo(),errors=[];
 const ctx=await browser.newContext({hasTouch:true,viewport:{width:1280,height:850}});
 try{
  await ctx.route("**/*",r=>{
   if(new URL(r.request().url()).origin===s.origin)return r.continue();
   errors.push("external");return r.abort();
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(6000);p.on("pageerror",()=>errors.push("script"));
  const find=selector=>p.locator(selector);
  const btn=name=>p.getByRole("button",{name,exact:true});
  const text=async (selector,label)=>find(selector).filter({hasText:label}).first().waitFor();
  const login=async()=>{await p.fill("#key",s.keys.reviewer);await p.press("#key","Enter");await find("#queue button").first().waitFor();};
  const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
   [...document.querySelectorAll("button:not([hidden]),select")].every(x=>!x.getClientRects().length||x.getBoundingClientRect().height>=43)));
  const select=async(index,label)=>{await find("#queue button").nth(index).tap();await text("#heading",label);};
  const choose=async (action,reason)=>{
   await p.getByRole("radio",{name:action}).check();
   await find("#reason").selectOption(reason);
   await btn("Revisar decisão").press("Enter");
   await find("dialog[open]").waitFor();
   assert(await find("#cancel").evaluate(x=>x===document.activeElement));
   await fits();
  };
  await p.goto(s.origin);await login();await text("article","Laboratório");
  for(const [width,height] of [[1440,900],[1280,800],[768,1024],[430,900],[390,844],[360,740],[844,390]]){
   await p.setViewportSize({width,height});await fits();
  }
  await p.setViewportSize({width:360,height:740});
  await btn("English").tap();await text("article","Applications open");
  await btn("Español").tap();await text("article","inscripción");
  await btn("Português").press("Enter");await text("article","Laboratório");
  assert(await btn("Revisar decisão").isDisabled());
  await choose("Aprovar","verified_content");await p.keyboard.press("Escape");
  assert.equal(s.state.receipts.size,0);
  await btn("Revisar decisão").tap();await btn("Confirmar decisão").tap();
  await text("#heading","Aprovada");await fits();
  await select(1,"Seminário");await text("article","14h");
  await choose("Devolver","changes_required");await btn("Confirmar decisão").press("Enter");
  await text("#heading","Devolvida");
  s.state.lose=true;s.state.hidden=true;
  await select(2,"Boletim");await choose("Rejeitar","policy_conflict");await btn("Confirmar decisão").tap();
  await text("#heading","Confirmação pendente");
  await btn("Consultar comprovante").tap();await text(".notice","registro visível");
  assert.equal(await find("#detail form").count(),0);
  await p.reload();await login();await select(2,"Confirmação pendente");
  s.state.hidden=false;await btn("Consultar comprovante").tap();await text("#heading","Rejeitada");
  assert.equal(s.state.actions.filter(a=>a==="write").length,3);
  await select(3,"expirada");await select(4,"revogada");
  assert.equal(await find("article").count(),0);
  await select(0,"Aprovada");
  s.state.items[0].revoked=true;
  await btn("Atualizar fila").tap();await text("#heading","revogada");
  assert.equal(await find(".receipt").count(),0);
  await btn("Encerrar sessão").tap();await find("#login").waitFor();
  assert.equal(await find("#detail").textContent(),"");
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(errors,[]);
  // Same self-contained output as the demonstration, with no live endpoint.
  const offline=require("../integration/export-review.cjs").exportReview();
  await p.route(s.origin+"/offline",route=>route.fulfill({contentType:"text/html; charset=utf-8",body:offline}));
  await p.goto(s.origin+"/offline");
  await text("article","Laboratório");
  await find("#lost").check();await choose("Aprovar","verified_content");
  await btn("Confirmar decisão").tap();await text("#heading","Confirmação pendente");
  await btn("Consultar comprovante").tap();await text("#heading","Aprovada");
  await fits();
  assert.deepEqual(errors,[]);
  console.log("OFFLINE_REVIEW_OK: simulated lost response and receipt recovery");
  console.log("RECEIVED_UI_OK: 7 viewport combinations, 3 languages, keyboard and touch, 3 decisions, recovery and revocation");
 }finally{await ctx.close();await s.close();}
};
