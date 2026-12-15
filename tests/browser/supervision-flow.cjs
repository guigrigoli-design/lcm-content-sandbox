"use strict";
const assert=require("node:assert/strict");
module.exports=async browser=>{
 const s=await require("../integration/supervision-demo-local.cjs").demo(),state=s.state,ctx=await browser.newContext({hasTouch:true,viewport:{width:1280,height:800}});
 try{
  const p=await ctx.newPage(),errors=[],calls=[];
  p.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",async r=>{assert.equal(new URL(r.request().url()).origin,s.origin);
   if(r.request().method()==="POST")calls.push(r.request().postDataJSON().action);await r.continue();});
  await p.goto(s.origin);await p.fill("#key",s.keys.issuer);await p.press("#key","Enter");
  await p.locator("#workspace").waitFor();assert.equal(await p.locator("#items article").count(),10);
  for(const [width,height] of [[1440,900],[1280,800],[768,1024],[430,900],[390,844],[844,390],[360,740]]){
   await p.setViewportSize({width,height});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await p.selectOption("#filter","terminal");assert.equal(await p.locator("#items article").count(),2);
  await p.locator("#items article button").first().press("Enter");await p.locator("#history").waitFor();
  assert.equal(await p.locator("#history-items dl").count(),1);await p.locator("#close-history").press("Enter");
  assert(await p.locator("#history").isHidden());assert(await p.locator("#items article button").first().evaluate(x=>x===document.activeElement));
  await p.locator("#next").tap();await p.waitForFunction(()=>document.querySelectorAll("#items article").length===2);
  assert(await p.locator("#next").isDisabled());assert(await p.locator("#history").isHidden());
  await p.locator("#first").tap();await p.waitForFunction(()=>document.querySelectorAll("#items article").length===10);
  assert(await p.getByRole("button",{name:"Renovar designação"}).isDisabled());assert(await p.getByRole("button",{name:"Revogar designação"}).isDisabled());
  state.aal="aal1";await p.locator("#refresh").tap();await p.locator("#login").waitFor();
  assert.equal(await p.locator("#items article").count(),0);assert.equal(await p.locator("#history-items").textContent(),"");
  state.aal="aal2";await p.fill("#key",s.keys.issuer);await p.press("#key","Enter");await p.locator("#workspace").waitFor();
  await p.locator("#logout").tap();await p.locator("#login").waitFor();
  assert.equal(await p.locator("#items").textContent(),"");assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert(calls.every(x=>["list","history","logout"].includes(x)));assert.deepEqual(errors,[]);
  console.log("SUPERVISION_UI_OK: 7 viewports, keyboard, pagination, filtering, history, downgrade and logout");
 }finally{await ctx.close();await s.close();}
};
