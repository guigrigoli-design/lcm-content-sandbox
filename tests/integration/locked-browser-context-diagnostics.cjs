"use strict";
// Test-only Playwright instrumentation. No request bodies, URLs beyond enum, headers, tokens or content emitted.
const Module=require("node:module"),assert=require("node:assert/strict"),path=require("node:path");
const origin="http://127.0.0.1:18771",load=Module._load;
function enabled(env){return env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&env.GITHUB_REPOSITORY_ID==="1489289295"&&env.LCM_PRIVATE_BROWSER_CI==="yes"&&env.LCM_LOCKED_TOOLS_DIAGNOSTIC==="yes"&&env.PGHOST==="127.0.0.1"&&env.PGDATABASE==="lcm_local_ci";}
function classify(url){try{const u=new URL(url);return u.origin===origin&&["/","/start.mjs","/review.css","/console"].includes(u.pathname)?u.pathname:"other";}catch{return "other";}}
function statusCategory(s){return [200,400,403,404,405,409,413,415,503].includes(s)?s:"other";}
function attach(page){
 const events=[],starts=new WeakMap();page.on("request",r=>starts.set(r,Date.now()));const elapsed=r=>starts.has(r)?Date.now()-starts.get(r):null;const add=(type,data)=>{if(events.length<100)events.push({type,...data});};
 page.on("response",r=>add("response",{route:classify(r.url()),status:statusCategory(r.status()),elapsedMs:elapsed(r.request())}));
 page.on("requestfailed",r=>add("requestfailed",{route:classify(r.url()),reason:/ERR_ABORTED/.test(r.failure()?.errorText||"")?"aborted":"other",elapsedMs:elapsed(r)}));
 page.on("pageerror",()=>add("pageerror",{}));
 page.on("console",m=>{if(m.type()==="error"||m.type()==="warning")add("console",{level:m.type(),csp:/content security policy|violates.*policy/i.test(m.text())});});
 const close=page.close.bind(page);
 const snapshot=async()=>page.evaluate(()=>{const $=id=>document.getElementById(id),s=$("status")?.textContent||"";return {loginVisible:$("login")?.hidden===false,workspaceVisible:$("workspace")?.hidden===false,queueCount:$("queue")?.children.length??null,refreshDisabled:$("refresh")?.disabled??null,state:/Consulta indisponível/.test(s)?"unavailable":/Fila consultada/.test(s)?"listed":/Nenhuma proposta/.test(s)?"empty":/Consultando/.test(s)?"pending":/inválida/.test(s)?"invalid":"other"};}).catch(()=>null);
 return async()=>{console.log("PRIVATE_LOCKED_BROWSER_DIAGNOSTIC "+JSON.stringify({events,state:await snapshot()}));};
}
function install(){
 assert(enabled(process.env),"diagnostic scope");
 const wrapped=new WeakSet();
 Module._load=function(request,parent,isMain){
  if(request==="./private-browser-run.cjs"&&parent?.filename===path.resolve(__dirname,"authority-registry-pg.cjs")){assert(process.env.LCM_LOCKED_CONTEXT_ASSERTION==="yes","context assertion gate");return load.call(this,path.resolve(__dirname,"private-browser-context-run.cjs"),parent,isMain);}
  const result=load.apply(this,arguments);if(request!=="playwright"||!result.chromium||wrapped.has(result.chromium))return result;
  const resolved=Module._resolveFilename(request,parent,isMain);assert(resolved.startsWith(path.join(process.env.RUNNER_TEMP,"lcm-bundler/node_modules/playwright")+"/"),"pinned playwright");
  wrapped.add(result.chromium);const launch=result.chromium.launch.bind(result.chromium);
  result.chromium.launch=async(...args)=>{
   const browser=await launch(...args),newContext=browser.newContext.bind(browser),close=browser.close.bind(browser),snapshots=[];
   browser.newContext=async(...a)=>{const ctx=await newContext(...a);ctx.on("page",p=>snapshots.push(attach(p)));return ctx;};
   browser.close=async(...a)=>{for(const snapshot of snapshots)await snapshot();return close(...a);};return browser;
  };return result;
 };
}
module.exports={enabled,classify,statusCategory};
if(process.env.LCM_LOCKED_TOOLS_DIAGNOSTIC==="yes")install();
