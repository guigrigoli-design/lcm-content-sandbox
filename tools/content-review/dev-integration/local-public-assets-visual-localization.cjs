"use strict";
// Local experimental distribution. No institutional writes, deployment, or public output directory.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{createHash}=require("node:crypto"),{createRequire}=require("node:module");
const stability=require("./visual-stability.cjs"),stablePlan=require("../../../docs/03g8o6-visual-stability.json");
const diagnostics=require("./visual-diagnostics.cjs"),diagnosticPlan=require("../../../docs/03g8o7-visual-diagnostics.json");
const locality=require("./visual-localization.cjs"),localPlan=require("../../../docs/03g8o8-visual-localization.json");
const responsive=require("../../../docs/03g8o5-responsive-license.json"),{verifyResponsivePlan,compareVisual}=require("./responsive-license-plan.cjs");
const pins=require("../../../docs/03g8o4-vendor-integrity.json"),{verifyPlan,verifyMedia,verifyDistribution}=require("./public-vendor-pins.cjs");
const p=require("../../../docs/03g8o-local-public-assets.json"),source=require("../../../docs/03g8a-public-reconciliation.json"),{prepareFromLocalGit}=require("./public-reconciliation.cjs"),{comparePortal}=require("./public-regression.cjs");
const sha=b=>createHash("sha256").update(b).digest("hex"),check=(v,w)=>{if(!v)throw Error("LOCAL_PUBLIC_ASSETS_BLOCKED:"+w);};
const urls={"https://cdn.tailwindcss.com":"vendor/tailwind.css","https://cdn.jsdelivr.net/npm/alpinejs@3.13.3/dist/cdn.min.js":"vendor/alpine.js","https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css":"vendor/fontawesome/css/all.min.css",...Object.fromEntries(p.flags.map(x=>["https://flagcdn.com/w40/"+x+".png","vendor/flags/"+x+".png"]))};
const newsUrl="https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=80&w=2070&auto=format&fit=crop",newsPath="vendor/news-image.jpg";
const fallbacks={"https://via.placeholder.com/150":"vendor/placeholder.svg","https://via.placeholder.com/150?text=Ausente":"vendor/placeholder.svg","https://via.placeholder.com/800x400?text=LCM+Imagem+Ausente":"vendor/placeholder.svg"};
const replaceFallback=s=>Object.keys(fallbacks).sort((a,b)=>b.length-a.length).reduce((a,u)=>a.split(u).join(fallbacks[u]),s);
const normalizeMedia=s=>replaceFallback(s).split(newsUrl).join(newsPath).split(newsUrl.replaceAll("&","&amp;")).join(newsPath);
function isTailwindReference(value){try{return new URL(value).href==="https://cdn.tailwindcss.com/";}catch{return false;}}
function rewriteIndex(s){
 const tag='<script src="https://cdn.tailwindcss.com"></script>';
 check(s.split(tag).length===2,"tailwind-tag");
 s=s.replace(tag,'<link rel="stylesheet" href="vendor/tailwind.css">');
 for(const [a,b] of Object.entries(urls).slice(1)){check(s.split(a).length===2,"external-tag");s=s.replace(a,b);}
 check(!Object.keys(urls).some(u=>s.includes(u)),"external-tag-remains");return s;
}
function scope({mode,configuredMarker}={}){check(mode==="local-test"&&configuredMarker===p.stage&&p.decision==="NO_GO"&&p.deployment==="blocked"&&p.result===null&&p.licenseApproval===null&&!p.hostedVerified,"scope");}
function digest(map){return sha(JSON.stringify([...map].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,b])=>[k,b.length,sha(b)])));}
async function build(bundle,directory,flagDir){
 const baseline=new Map(bundle.paths.map(k=>[k,bundle.readAsset(k)]));check(digest(baseline)===p.baseDistribution,"baseline");
 const local=new Map(baseline),req=createRequire(path.join(directory,"package.json")),pkgRoot={};
 for(const [name,version] of Object.entries(p.versions)){
  const f=req.resolve(name+"/package.json");check(fs.realpathSync(f)===f&&f.startsWith(directory+"/node_modules/")&&JSON.parse(fs.readFileSync(f)).version===version,"version:"+name);pkgRoot[name]=path.dirname(f);
 }
 const read=(pkg,f)=>{const a=path.join(pkgRoot[pkg],f);check(fs.lstatSync(a).isFile()&&fs.realpathSync(a)===a,"vendor-file");return fs.readFileSync(a);};
 const add=(k,b)=>{check(!local.has(k)&&Buffer.isBuffer(b)&&b.length>0,"vendor-path");local.set(k,b);};
 const tailwind=req("tailwindcss"),postcss=req("postcss");
 const raw=[...baseline].filter(([k])=>/\.(html|js|json)$/.test(k)).map(([k,b])=>({raw:b.toString("utf8"),extension:path.extname(k).slice(1)}));
 const compile=async()=>Buffer.from((await postcss([tailwind({content:raw,theme:{extend:{}},plugins:[]})]).process("@tailwind base;\n@tailwind components;\n@tailwind utilities;",{from:undefined})).css);
 const css=await compile();check(css.equals(await compile())&&css.length>1000,"css-reproducibility");add("vendor/tailwind.css",css);
 add("vendor/alpine.js",read("alpinejs","dist/cdn.min.js"));
 const fa=read("@fortawesome/fontawesome-free","css/all.min.css");add("vendor/fontawesome/css/all.min.css",fa);
 const fonts=[...new Set([...fa.toString().matchAll(/url\(\.\.\/webfonts\/([a-z0-9.-]+\.(?:woff2|ttf))\)/g)].map(x=>x[1]))].sort();
 check(fonts.length>0&&!/url\(\s*['"]?https?:/i.test(fa.toString()),"font-references");for(const f of fonts)add("vendor/fontawesome/webfonts/"+f,read("@fortawesome/fontawesome-free","webfonts/"+f));
 for(const f of p.flags){const a=path.join(flagDir,f+".png");check(fs.realpathSync(a)===a&&fs.lstatSync(a).isFile(),"flag-file");const b=fs.readFileSync(a);check(b.length>=33&&b.length<=32768&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(16)===40,"flag-format");add("vendor/flags/"+f+".png",b);}
 add("vendor/placeholder.svg",Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400"><rect width="800" height="400" fill="#e2e8f0"/><path d="M240 280 350 170 420 235 485 150 560 280Z" fill="#94a3b8"/></svg>'));
 for(const [k,b] of baseline){if(k==="index.html")local.set(k,Buffer.from(rewriteIndex(b.toString())));else if(k.endsWith(".js")){const s=b.toString(),r=replaceFallback(s);if(s!==r)local.set(k,Buffer.from(r));}}
 const news=JSON.parse(baseline.get("data_news.json").toString());check(news.filter(n=>n.image===newsUrl).length===1&&news.filter(n=>/^https?:/.test(n.image)).length===1,"news-source");
 const newsFile=path.join(flagDir,"news-image.jpg");check(fs.realpathSync(newsFile)===newsFile&&fs.lstatSync(newsFile).isFile(),"news-file");const newsBytes=fs.readFileSync(newsFile);check(newsBytes.length>1024&&newsBytes.length<=8*1024*1024&&newsBytes[0]===255&&newsBytes[1]===216&&newsBytes.at(-2)===255&&newsBytes.at(-1)===217,"news-jpeg");add(newsPath,newsBytes);
 const home="js/modules/view_home.js",homeText=local.get(home).toString(),expr="LCMContent.image(n.image)";check(homeText.split(expr).length===2,"news-renderer");local.set(home,Buffer.from(homeText.replace(expr,"(n.image === "+JSON.stringify(newsUrl)+" ? "+JSON.stringify(newsPath)+" : "+expr+")")));
 const changed=[...baseline].filter(([k,b])=>!b.equals(local.get(k))).map(([k])=>k).sort();
 check(changed.includes("index.html")&&changed.every(k=>["index.html","js/app_core.js","js/modules/view_domains.js","js/modules/view_researchers.js","js/modules/view_emeriti.js","js/modules/view_home.js"].includes(k)),"changed");
 const licenses={};for(const [pkg,files] of [["tailwindcss",["LICENSE"]],["alpinejs",["LICENSE.md","LICENSE"]],["@fortawesome/fontawesome-free",["LICENSE.txt","LICENSE"]]]){const f=files.find(f=>fs.existsSync(path.join(pkgRoot[pkg],f)));licenses[pkg]=f?{file:f,sha256:sha(read(pkg,f)),state:"present-not-reviewed"}:{file:null,sha256:null,state:"missing-license-text"};}
 return {baseline,local,changed,fonts,licenses,chromium:req("@playwright/test").chromium};
}
async function compare(b,browser,viewport,order){
 const origin="http://127.0.0.1:18772",menu=["home","domains","emeriti","leadership","all_researchers","cnp","theses","publications","events","contact"],langs=[["pt","Português"],["en","English"],["es","Español"]];
 const mime=k=>k.endsWith(".jpg")?"image/jpeg":k.endsWith(".png")?"image/png":k.endsWith(".svg")?"image/svg+xml":k.endsWith(".css")?"text/css":k.endsWith(".woff2")?"font/woff2":k.endsWith(".ttf")?"font/ttf":k.endsWith(".js")?"text/javascript":k.endsWith(".json")?"application/json":"text/html";
 async function inspect(localMode){
  const ctx=await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"}),errors=[],unexpected=[],external=new Set(),renders={},layout={},screens={},pixels={},overflow={},captureDetails={};
  try{
   await ctx.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());if(req.method()!=="GET"){unexpected.push("method");return route.abort();}
    let k=u.pathname==="/"? "index.html":u.pathname.slice(1),bytes;
    if(u.origin===origin)bytes=(localMode?b.local:b.baseline).get(k);
    else {
     if(u.origin==="https://www.google.com"&&u.pathname==="/maps/embed"){external.add("google-map-blocked");return route.abort();}
     if(localMode){unexpected.push({kind:"external",origin:u.hostname,resource:req.resourceType(),pathHash:sha(u.pathname).slice(0,16)});return route.abort();}
     if(isTailwindReference(req.url())){return route.fulfill({contentType:"text/javascript",body:"{const s=document.createElement('style');s.textContent="+JSON.stringify(b.local.get("vendor/tailwind.css").toString())+";document.head.appendChild(s);}"});}
     k=(req.url()===newsUrl?newsPath:null)||urls[req.url()]||fallbacks[req.url()]||(u.origin==="https://cdnjs.cloudflare.com"&&u.pathname.startsWith("/ajax/libs/font-awesome/6.4.2/webfonts/")?"vendor/fontawesome/webfonts/"+u.pathname.split("/").pop():null);
     if(k)bytes=b.local.get(k);
    }
    if(!bytes){if(k!=="favicon.ico")unexpected.push({kind:"missing",origin:u.origin===origin?"local":u.hostname,resource:req.resourceType(),pathHash:sha(u.pathname).slice(0,16)});return route.fulfill({status:404,body:"Not found"});}
    return route.fulfill({status:200,contentType:mime(k),body:bytes});
   });
   const page=await ctx.newPage();page.setDefaultTimeout(15000);page.on("pageerror",()=>errors.push("pageerror"));
   let stage="initial";
   const diagnostic=async()=>{const s=await page.evaluate(()=>{const a=document.body?._x_dataStack?.[0];return {initialized:!!a,loading:a?.loading===true,view:typeof a?.view==="string"?a.view:null,lang:a?.lang??null,content:!!document.querySelector("main [x-html]")?.innerHTML.trim()};}).catch(()=>null);console.log("PUBLIC_VENDOR_DIAGNOSTIC "+JSON.stringify({localMode,stage,state:s,errors:errors.length,unexpected:unexpected.length,resourceCategories:unexpected.slice(0,30)}));};
   try{
   await page.goto(origin,{waitUntil:"domcontentloaded"});
   const wait=async(v,l)=>page.waitForFunction(([v,l])=>{const a=document.body._x_dataStack?.[0];return a&&a.loading===false&&a.view===v&&a.lang===l&&!!document.querySelector("main [x-html]")?.innerHTML.trim();},[v,l]);
   await wait("home","pt");
   const capture=async(key)=>{renders[key]=sha(normalizeMedia(await page.locator("main [x-html]").innerHTML()));overflow[key]=await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));};
   const navClick=async(index)=>{const toggle=page.locator("#lcm-menu-toggle");if(await toggle.isVisible()&&await toggle.getAttribute("aria-expanded")!=="true")await toggle.click();await page.locator("#lcm-navigation button").nth(index).click();};
   for(const [lang,label] of langs){
    stage="language:"+lang;
    const previous=await page.evaluate(()=>document.body._x_dataStack[0].view);
    await page.getByRole("button",{name:label,exact:true}).click();
    await wait(previous,lang);
    for(const view of menu){
     stage=lang+"/"+view;
     await navClick(menu.indexOf(view));await wait(view,lang);await capture(lang+"/"+view);
     if(view==="cnp")for(const sub of ["coords","docs","students"]){await page.locator('main button[\\@click="setCnpSubView(\''+sub+'\')"]').click();await page.waitForFunction(s=>document.body._x_dataStack[0].cnpSubView===s,sub);await capture(lang+"/cnp/"+sub);}
     if(["domains","publications","contact"].includes(view)){
      await page.evaluate(async()=>{await document.fonts.ready;});const metrics=await page.evaluate(()=>{const e=document.querySelector("main"),nav=document.querySelector("#lcm-navigation"),r=e.getBoundingClientRect(),n=nav.getBoundingClientRect();return [r.x,r.y,r.width,r.height,n.width,n.height,document.documentElement.scrollWidth];});layout[lang+"/"+view]=metrics;
      const capture=await diagnostics.capture(page,{animations:"disabled",caret:"hide",mask:[page.locator("iframe")],maskColor:"#d1d5db",timeout:15000});
      screens[lang+"/"+view]=capture.hash;pixels[lang+"/"+view]=capture.png;captureDetails[lang+"/"+view]={attempts:capture.attempts,images:capture.images,metadata:capture.metadata};
      if(lang+"/"+view===localPlan.criteria.target)captureDetails[lang+"/"+view].localization=await locality.inspect(page,viewport);
     }
    }
    await navClick(menu.length);await wait("researcher_login",lang);check(await page.locator("main input[type=password]").count()===0,"login");await capture(lang+"/researcher_login");
   }
   const state=await page.evaluate(()=>{const a=document.body._x_dataStack[0];return [a.data.publications.length,a.data.researchers.length,a.data.ic.students.length,a.isLoggedIn,localStorage.length,sessionStorage.length];});
   check(JSON.stringify(state)===JSON.stringify([65,43,2,false,0,0]),"state");check(errors.length===0&&unexpected.length===0,"browser-resource-or-error");
   return {renders,layout,screens,pixels,overflow,captureDetails,external:[...external].sort()};
   }catch(e){await diagnostic();throw e;}
  }finally{await ctx.close();}
 }
 const first=await inspect(order==="candidate-first"),second=await inspect(order!=="candidate-first"),a=order==="reference-first"?first:second,c=order==="reference-first"?second:first;check(JSON.stringify(a.renders)===JSON.stringify(c.renders)&&Object.keys(c.renders).length===42,"render-parity");
 if(JSON.stringify(a.layout)!==JSON.stringify(c.layout))console.log("PUBLIC_VENDOR_LAYOUT_DIAGNOSTIC "+JSON.stringify({groups:Object.keys(a.layout).filter(k=>JSON.stringify(a.layout[k])!==JSON.stringify(c.layout[k]))}));
 check(JSON.stringify(a.layout)===JSON.stringify(c.layout)&&Object.keys(c.layout).length===9,"layout-parity");
 const visual=compareVisual(a.screens,c.screens,9),overflowGroups=Object.keys(c.overflow).filter(k=>c.overflow[k]>1),newOverflow=Object.keys(c.overflow).filter(k=>c.overflow[k]>Math.max(1,a.overflow[k]));
 console.log("RESPONSIVE_DIAGNOSTIC_VIEWPORT "+JSON.stringify({order,viewport,browserComparisons:42,layoutComparisons:9,visual,overflowGroups,newOverflow,referenceCaptures:a.captureDetails,candidateCaptures:c.captureDetails}));
 if(visual.differences.length){const dc=await browser.newContext({serviceWorkers:"block"});try{const dp=await dc.newPage();for(const key of visual.differences){const pixels=await diagnostics.decodeDiff(dp,a.pixels[key],c.pixels[key]);console.log("RESPONSIVE_PIXEL_DIFFERENCE "+JSON.stringify({order,viewport,key,referenceHash:a.screens[key],candidateHash:c.screens[key],pixels,reference:a.captureDetails[key],candidate:c.captureDetails[key]}));}}finally{await dc.close();}}
 const key=localPlan.criteria.target,target={referenceHash:a.screens[key],candidateHash:c.screens[key],referencePoint:a.captureDetails[key].localization,candidatePoint:c.captureDetails[key].localization};
 console.log("VISUAL_LOCALIZATION_POINT "+JSON.stringify({order,viewport,key,...target,pointMetadataEqual:JSON.stringify(target.referencePoint)===JSON.stringify(target.candidatePoint)}));
 // Record all viewport results before the final strict visual and overflow verdict.
 return {viewport,browserComparisons:42,layoutComparisons:9,screenshotComparisons:9,screenshotMatches:visual.matching,visualDifferences:visual.differences,newOverflow,existingOverflowGroups:overflowGroups.length,target,controlledLocalReference:true,liveVisualParity:false,externalMapRetained:true};
}
async function run(){
 scope({mode:"local-test",configuredMarker:p.stage});
 check(process.env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_LOCAL_PUBLIC_CI==="yes"&&process.versions.node.startsWith("22.")&&Object.values(os.networkInterfaces()).flat().every(x=>x.internal),"ci");
 const directory=path.join(process.env.RUNNER_TEMP,"lcm-public-site"),flagDir=path.join(process.env.RUNNER_TEMP,"lcm-flags");check(fs.realpathSync(directory)===directory&&fs.realpathSync(flagDir)===flagDir,"directories");
 const bundle=prepareFromLocalGit({mode:"local-test",configuredMarker:source.stage,sourceDirectory:directory});const original=await comparePortal(bundle);
 stability.verifyPlan({mode:"local-test",configuredMarker:stablePlan.stage});
 diagnostics.verifyPlan({mode:"local-test",configuredMarker:diagnosticPlan.stage});
 locality.verifyPlan({mode:"local-test",configuredMarker:localPlan.stage});
 const notice=stability.noticeProjection();console.log("LICENSE_NOTICE_PROJECTION "+JSON.stringify(notice));
 verifyResponsivePlan({mode:"local-test",configuredMarker:responsive.stage});
 verifyPlan({mode:"local-test",configuredMarker:pins.stage});
 const media=verifyMedia(flagDir),b=await build(bundle,directory,flagDir),integrity=verifyDistribution(b),browser=await b.chromium.launch({headless:true,args:["--disable-background-networking"]});const trials=[];try{for(const order of diagnosticPlan.criteria.orders){const evidence=[];for(const viewport of localPlan.criteria.viewports)evidence.push(await compare(b,browser,viewport,order));const summary=locality.summarize(order,evidence);trials.push({summary,viewports:evidence});console.log("RESPONSIVE_DIAGNOSTIC_TRIAL "+JSON.stringify(summary));}}finally{await browser.close();}
 const selfComparison=locality.compareWithinOrders(trials);
 console.log("VISUAL_LOCALIZATION_VERDICT "+JSON.stringify({trials:trials.map(x=>x.summary),selfComparison,candidateAssets:b.local.size,distributionSha256:digest(b.local),pixelTolerance:0,fullVisualApproval:false,licenseRedistributionApproved:false,hostedVerified:false,deployment:"blocked",decision:"NO_GO"}));
 check(trials.length===2&&trials.every(x=>x.summary.passed)&&selfComparison.every(x=>x.referenceStable&&x.candidateStable),"focused-exact-parity");
 return {stage:localPlan.stage,notice,integrity,media,baseAssets:79,candidateAssets:b.local.size,baseVmComparisons:original.renderComparisons,trials,distributionSha256:digest(b.local),controlledLocalReference:true,liveVisualParity:false,externalMapRetained:true,licenseRedistributionApproved:false,hostedVerified:false,deployment:"blocked"};
}
module.exports={scope,rewriteIndex,replaceFallback,digest,isTailwindReference};
if(require.main===module)run().then(r=>console.log("VISUAL_LOCALIZATION_EVIDENCE "+JSON.stringify(r)),e=>{console.error(e.message);process.exitCode=1;});
