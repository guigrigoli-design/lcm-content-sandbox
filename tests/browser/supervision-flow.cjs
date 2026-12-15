"use strict";
const assert=require("node:assert/strict");
const {createSupervisionConsole}=require("../../tools/admin-center/supervision/console.cjs");
const {serveSupervision}=require("../../tools/admin-center/serve-executor-local.cjs");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
module.exports=async browser=>{
 const now=Date.now(),state={role:"issuer",aal:"aal2",userId:uid(90),sessionId:uid(91)};
 const items=Array.from({length:12},(_,i)=>{
  const mandateState=["unassigned","active","revoked","expired"][i%4],terminal=i%4===2;
  return {id:uid(i+1),version:1,kind:i%2?"events":"news",mandate:mandateState==="unassigned"?null:uid(i+100),
   mandateState,expiresAt:mandateState==="unassigned"?null:now+60000,editorialState:terminal?"decided":"undecided",
   receiptState:terminal?"recorded":"not_observed",renewals:0,category:terminal?"terminal":mandateState==="active"?"reviewInProgress":"administrativeAttention",acknowledgement:"not_assessed"};
 });
 const dispatch=createSupervisionConsole({mode:"local-test",authorize:async()=>state,
  read:async({after,limit})=>{
   const rows=items.filter(x=>!after||x.id>after),page=rows.slice(0,limit);
   const counts={administrativeAttention:0,reviewInProgress:0,terminal:0};
   for(const row of page)counts[row.category]++;
   return {asOf:now,items:page,next:rows.length>limit?page.at(-1).id:null,counts,countsScope:"page",mayRetry:false};
  },
  history:async id=>({truncated:false,items:items.find(x=>x.id===id).mandate?[{mandate:items.find(x=>x.id===id).mandate,state:"active",grantedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString(),revokedAt:null}]:[]})
 });
 const s=await serveSupervision(dispatch),ctx=await browser.newContext({hasTouch:true,viewport:{width:1280,height:800}});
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
