"use strict";
const assert=require("node:assert/strict");
const {demo}=require("../integration/central-demo-local.cjs");
module.exports=async browser=>{
 const s=await demo({review:true,supervision:true}),ctx=await browser.newContext({hasTouch:true,viewport:{width:1280,height:800}});
 try{
  const p=await ctx.newPage(),errors=[],calls=[];
  p.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",async r=>{
   assert.equal(new URL(r.request().url()).origin,s.origin);
   if(r.request().method()==="POST")calls.push(r.request().postDataJSON().action);
   await r.continue();
  });
  const login=async role=>{await p.fill("#key",s.keys[role]);await p.press("#key","Enter");await p.locator("#central").waitFor();await p.locator("#cards strong").first().waitFor();};
  const post=async(role,body)=>fetch(s.origin+"/console",{method:"POST",headers:{Origin:s.origin,Authorization:"Bearer "+s.keys[role],"Content-Type":"application/json"},body:JSON.stringify(body)});
  await p.goto(s.origin);await login("issuer");
  assert.equal(await p.locator("#profile").textContent(),"Perfil · Emissor");
  assert(await p.locator("#history").isHidden());assert(await p.locator("#assign").isHidden());
  assert.equal(await p.locator("#cards strong").count(),3);
  assert.equal((await post("issuer",{page:"management",action:"list"})).status,409);
  assert.equal((await post("issuer",{page:"supervision",action:"renew",id:"00000000-0000-4000-8000-000000000001"})).status,409);
  await p.locator("#section").press("Enter");await p.locator("#issuer-items article").first().waitFor();
  assert.equal(await p.locator("#issuer-items article").count(),10);
  await p.selectOption("#issuer-filter","terminal");assert.equal(await p.locator("#issuer-items article").count(),2);
  await p.locator("#issuer-items article button").first().press("Enter");await p.locator("#issuer-history-title").waitFor();
  assert(await p.locator("#issuer-history-title").evaluate(x=>x===document.activeElement));
  await p.getByRole("button",{name:"Fechar histórico"}).press("Enter");
  assert(await p.locator("#issuer-items article button").first().evaluate(x=>x===document.activeElement));
  await p.getByRole("button",{name:"Próxima página"}).tap();await p.waitForFunction(()=>document.querySelectorAll("#issuer-items article").length===2);
  assert(await p.getByRole("button",{name:"Próxima página"}).isDisabled());
  await p.getByRole("button",{name:"Primeira página"}).tap();await p.waitForFunction(()=>document.querySelectorAll("#issuer-items article").length===10);
  for(const width of [1440,768,430,360]){await p.setViewportSize({width,height:800});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  assert(await p.getByRole("button",{name:"Renovar designação"}).isDisabled());assert(await p.getByRole("button",{name:"Revogar designação"}).isDisabled());
  for(const role of ["author","reviewer","manager","executor","reconciler"])assert.equal((await post(role,{page:"supervision",action:"list"})).status,409);
  s.issuerState.aal="aal1";await p.locator("#refresh").tap();await p.locator("#access").waitFor();
  assert.equal(await p.locator("#items").textContent(),"");assert.equal(await p.locator("#detail").textContent(),"");
  s.issuerState.aal="aal2";await login("issuer");await p.locator("#logout").tap();await p.locator("#access").waitFor();
  assert.equal((await post("issuer",{page:"home",action:"list"})).status,403);
  await login("manager");assert.equal(await p.locator("#profile").textContent(),"Perfil · Gestor");
  assert(await p.locator("#history").isVisible());assert.equal(await p.locator("#issuer-items").count(),0);
  await p.locator("#section").tap();await p.locator("#assign").waitFor();await p.locator("#logout").tap();await p.locator("#access").waitFor();
  await login("reviewer");assert(await p.locator("#checking").isVisible());assert.equal(await p.locator("#issuer-actions").count(),0);
  await p.locator("#logout").tap();await p.locator("#access").waitFor();
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(errors,[]);assert(calls.every(x=>["list","history","logout","open","read"].includes(x)));
  console.log("UNIFIED_CENTRAL_OK: six credentials, cross-profile denial, issuer pagination, downgrade and role switch");
 }finally{await ctx.close();await s.close();}
};
