"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/persistent-http-demo.cjs");
module.exports=async browser=>{
 const s=await demo(),ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 try{
  const p=await ctx.newPage(),errors=[],calls=[];p.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",r=>{
   assert.equal(new URL(r.request().url()).origin,s.origin);
   if(r.request().method()==="POST")calls.push(r.request().postDataJSON().action);
   return r.continue();
  });
  const heading=text=>p.locator("#heading").filter({hasText:text}).waitFor();
  const btn=name=>p.getByRole("button",{name,exact:true});
  const login=async()=>{await p.fill("#key",s.key);await p.press("#key","Enter");await p.locator("#queue button").first().waitFor();};
  const select=()=>p.locator("#queue button").first().tap();
  await p.goto(s.origin);await login();await select();await heading("Sem reserva observada");
  await p.locator("article").first().waitFor();await btn("English").tap();
  assert.match(await p.locator("article").first().textContent(),/Applications open/);
  await btn("Reservar tentativa").tap();await heading("Reserva registrada");
  const saved=[...s.checkpoints.values()][0].attempt;
  await p.reload();await login();await select();await heading("Reserva registrada");
  assert.equal(s.state.reserves,1);assert.equal([...s.checkpoints.values()][0].attempt,saved);
  await p.getByRole("radio",{name:"Aprovar",exact:true}).check();await p.selectOption("#reason","verified_content");
  await btn("Revisar decisão").tap();await p.locator("dialog[open]").waitFor();
  await btn("Voltar").tap();assert.equal(s.state.writes,0);
  await btn("Revisar decisão").tap();s.state.lose=true;s.state.hidden=true;
  await btn("Confirmar decisão").tap();await heading("Confirmação pendente");
  await btn("Consultar estado").tap();await heading("Decisão registrada");
  await btn("Consultar comprovante").tap();await heading("Confirmação pendente");
  assert.equal(await p.locator("#detail form").count(),0);
  await p.reload();await login();await select();await heading("Decisão registrada");
  s.state.hidden=false;await btn("Consultar comprovante").tap();await heading("Aprovada");
  assert.equal(s.state.writes,1);assert.equal(s.state.reserves,1);assert.equal(calls.filter(x=>x==="write").length,1);
  assert.equal(s.receipts.size,1);
  for(const width of [360,768,1440]){await p.setViewportSize({width,height:850});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  s.rows[0].revoked=true;await btn("Atualizar fila").tap();await heading("Selecione uma proposta");
  assert.equal(await p.locator("#detail .receipt").count(),0);
  assert.equal(await p.locator("#queue button").count(),2);
  await btn("Sair desta interface").tap();await p.locator("#login").waitFor();
  assert.equal(await p.locator("#detail").textContent(),"");
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);
  console.log("PERSISTENT_HTTP_UI_OK: reload, single reservation and decision, receipt recovery, revocation and local exit");
 }finally{await ctx.close();await s.close();}
};
