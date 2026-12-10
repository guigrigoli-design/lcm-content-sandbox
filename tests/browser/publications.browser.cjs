"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs"),http=require("node:http");
global.LCMContent=require("../../js/content-safety.js");
const {renderPublications}=require("../../tools/migration/public-renderers/view_publications.js");
const plan=require("../../tools/migration/approved-publications.json");
const docs=plan.assignments.map(({index,domain_id})=>({domain_id,title:"Synthetic article "+index,authors:"Synthetic author",year:2020+index%5,link:"https://example.invalid/article/"+index}));
const routes=new Map([["/alpine.js",fs.readFileSync("node_modules/alpinejs/dist/cdn.min.js")]]);
const pages=Object.fromEntries(["pt","en","es"].map(lang=>[lang,renderPublications({lang,data:{publications:docs},menuLabels:{[lang]:{publications:"Articles"}}})]));
routes.set("/dynamic.js",Buffer.from("window.publicationPages="+JSON.stringify(pages)+";"));
routes.set("/dynamic",Buffer.from('<!doctype html><html lang="pt"><head><script src="/dynamic.js"></script><script defer src="/alpine.js"></script></head><body><div x-data="{view:0,lang:\'pt\'}"><button id="open" @click="view=1">Articles</button><button id="leave" @click="view=0">Home</button><button id="en" @click="lang=\'en\'">EN</button><button id="es" @click="lang=\'es\'">ES</button><div x-html="view===1 ? publicationPages[lang] : \'Home\'"></div></div></body></html>'));

for(const lang of ["pt","en","es"]){
 const app={lang,data:{publications:docs},menuLabels:{[lang]:{publications:"Articles"}}};
 routes.set("/"+lang,Buffer.from('<!doctype html><html lang="'+lang+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"><script defer src="/alpine.js"></script></head><body><div x-data><div id="mount">'+renderPublications(app)+'</div></div></body></html>'));
}
(async()=>{
 const server=http.createServer((req,res)=>{if(req.method!=="GET"||!routes.has(req.url)){res.writeHead(404);return res.end();}res.setHeader("Content-Type",req.url.endsWith(".js")?"text/javascript":"text/html; charset=utf-8");res.end(routes.get(req.url));});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
 let browser;try{
  browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:390,height:844}}),external=[],errors=[];
  await context.route("**/*",r=>{if(r.request().url().startsWith(origin+"/"))return r.continue();external.push(r.request().url());return r.abort();});
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  for(const lang of ["pt","en","es"]){
   await page.goto(origin+"/"+lang);await page.waitForFunction(()=>!!window.Alpine);
   const select=page.locator("select"),visible=()=>page.locator("h4:visible").count();
   assert.equal(await visible(),65);
   for(const [id,n] of [[1,24],[2,19],[3,22],[0,65]]){
    await select.selectOption(String(id));await page.waitForFunction(n=>Array.from(document.querySelectorAll("h4")).filter(e=>e.getClientRects().length).length===n,n);
    assert.equal(await visible(),n);
   }
   assert.equal(await select.evaluate(e=>e.labels.length),1);
  }
  await page.goto(origin+"/dynamic");await page.waitForFunction(()=>!!window.Alpine);
  await page.locator("#open").click();await page.locator("select").waitFor();
  await page.locator("select").selectOption("2");await page.waitForFunction(()=>Array.from(document.querySelectorAll("h4")).filter(e=>e.getClientRects().length).length===19);
  await page.locator("#leave").click();await page.locator("select").waitFor({state:"detached"});
  await page.locator("#open").click();assert.equal(await page.locator("select").inputValue(),"0");assert.equal(await page.locator("h4:visible").count(),65);
  for(const lang of ["en","es"]){await page.locator("#"+lang).click();await page.locator("select").waitFor();assert.equal(await page.locator("select").inputValue(),"0");await page.locator("select").selectOption("3");await page.waitForFunction(()=>Array.from(document.querySelectorAll("h4")).filter(e=>e.getClientRects().length).length===22);}
  console.log("PUBLIC_DYNAMIC_BROWSER: navigation, reentry and language changes passed");
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log("PUBLIC_RENDERER_BROWSER 12/12 filters; 3 languages; 0 external requests; 0 JS errors");
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
