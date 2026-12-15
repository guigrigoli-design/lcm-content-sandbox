"use strict";
// Browser rehearsal: all public resources served from memory by Playwright.
// No HTTP server, CDN traffic, hosted access, screenshots or retained page data.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {createRequire}=require("node:module"),{createHash}=require("node:crypto");
const {prepareFromLocalGit}=require("./public-reconciliation.cjs");
const {comparePortal}=require("./public-regression.cjs");
const plan=require("../../../docs/03g8a-public-reconciliation.json");
const origin="http://127.0.0.1:18772";
const alpineURL="https://cdn.jsdelivr.net/npm/alpinejs@3.13.3/dist/cdn.min.js";
const sha=b=>createHash("sha256").update(b).digest("hex");
const menu=["home","domains","emeriti","leadership","all_researchers","cnp","theses","publications","events","contact"];
const languages=[["pt","Português"],["en","English"],["es","Español"]];
async function browserRegression(bundle,browser,alpine){
 const verified=await comparePortal(bundle);
 const read=async(get)=>{
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});
  const hits=new Set(),unexpected=new Set(),errors=[];
  try{
   await context.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.method()!=="GET"){unexpected.add("non-get");return route.abort();}
    if(req.url()===alpineURL)return route.fulfill({status:200,contentType:"text/javascript",body:alpine});
    if(u.origin!==origin)return route.abort(); // all other external resources blocked
    const p=u.pathname==="/"?"index.html":u.pathname.slice(1);
    if(u.search&&!(p.endsWith(".json")&&/^\?v=\d+$/.test(u.search))&&!(p.endsWith(".png")&&/^\?v=\d+$/.test(u.search)))return route.abort();
    const data=get(p);
    if(!data){unexpected.add(p);return route.fulfill({status:404,body:"Not found"});}
    hits.add(p);
    const mime=p.endsWith(".png")?"image/png":p.endsWith(".js")?"text/javascript":p.endsWith(".json")?"application/json":"text/html; charset=utf-8";
    return route.fulfill({status:200,contentType:mime,body:data});
   });
   const page=await context.newPage();page.setDefaultTimeout(15000);
   page.on("pageerror",()=>errors.push("pageerror"));
   await page.goto(origin,{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.querySelector("main [x-html]")?.innerHTML.trim()&&document.querySelector("body")?._x_dataStack?.[0]?.loading===false);
   const waitView=async(v,l)=>page.waitForFunction(([v,l])=>{const app=document.body._x_dataStack?.[0];return app?.view===v&&app.lang===l&&!!document.querySelector("main [x-html]")?.innerHTML.trim();},[v,l]);
   const capture=async()=>sha(await page.locator("main [x-html]").innerHTML());
   const renders={};
   for(const [lang,label] of languages){
    await page.getByRole("button",{name:label,exact:true}).click();
    await page.waitForFunction(l=>{const app=document.body._x_dataStack?.[0];return app?.lang===l&&!!app.view;},lang);
    for(const view of menu){
     await page.locator("#lcm-navigation button").nth(menu.indexOf(view)).click();
     await waitView(view,lang);renders[lang+"/"+view]=await capture();
     if(view==="cnp")for(const sub of ["coords","docs","students"]){
      await page.locator('main button[\\@click="setCnpSubView(\''+sub+'\')"]').click();
      await page.waitForFunction(s=>document.body._x_dataStack[0].cnpSubView===s,sub);
      renders[lang+"/cnp/"+sub]=await capture();
     }
    }
    await page.locator("#lcm-navigation button").last().click();await waitView("researcher_login",lang);
    assert.equal(await page.locator("main input[type=password]").count(),0);
    renders[lang+"/researcher_login"]=await capture();
   }
   const state=await page.evaluate(()=>{const a=document.body._x_dataStack[0];return {publications:a.data.publications.length,researchers:a.data.researchers.length,students:a.data.ic.students.length,loggedIn:a.isLoggedIn,localStorage:localStorage.length,sessionStorage:sessionStorage.length};});
   assert.deepEqual(state,{publications:65,researchers:43,students:2,loggedIn:false,localStorage:0,sessionStorage:0});
   assert.equal(errors.length,0,"page errors");
   // Chromium may request favicon automatically; it must still receive 404.
   assert([...unexpected].every(p=>p==="favicon.ico"),"unexpected local asset request");
   assert.equal([...hits].filter(p=>p.endsWith(".json")).length,10);
   return {renders,state};
  }finally{await context.close();}
 };
 const before=await read(bundle.readOriginal),after=await read(bundle.readAsset);
 assert.deepEqual(after,before,"browser functional regression");
 return {...verified,browserComparisons:Object.keys(before.renders).length,browser:"chromium-offline-functional",externalResources:"blocked-except-local-pinned-alpine",visualLayoutVerified:false};
}
async function run(sourceDirectory){
 assert(path.isAbsolute(sourceDirectory));
 const bundle=prepareFromLocalGit({mode:"local-test",configuredMarker:plan.stage,sourceDirectory});
 // Only use already installed dependencies. No npm install or network fetching.
 const requireLocal=createRequire(path.join(fs.realpathSync(sourceDirectory),"package.json"));
 const manifest=requireLocal("alpinejs/package.json");
 assert.equal(manifest.version,"3.13.3");
 const alpine=fs.readFileSync(path.join(path.dirname(requireLocal.resolve("alpinejs/package.json")),"dist/cdn.min.js"));
 const {chromium}=requireLocal("@playwright/test");
 const browser=await chromium.launch({headless:true,args:["--disable-background-networking"]});
 try{return await browserRegression(bundle,browser,alpine);}finally{await browser.close();}
}
module.exports={browserRegression,run};
if(require.main===module){
 if(process.argv.length!==3)throw Error("Usage: node tools/content-review/dev-integration/public-browser-regression.cjs /absolute/local/site-repository");
 run(process.argv[2]).then(r=>process.stdout.write(JSON.stringify(r,null,2)+"\n"),()=>{process.stderr.write("PUBLIC_BROWSER_REGRESSION_BLOCKED\n");process.exitCode=1;});
}
