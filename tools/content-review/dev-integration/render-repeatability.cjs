"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),p=require("../../../docs/03g8o9-render-repeatability.json"),locality=require("./visual-localization.cjs"),diagnostics=require("./visual-diagnostics.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),sha=b=>createHash("sha256").update(b).digest("hex"),check=(v,w)=>{if(!v)throw Error("RENDER_REPEATABILITY_BLOCKED:"+w);},exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function verifyPlan({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&p.scope==="local-test"&&p.decision==="NO_GO"&&p.deployment==="blocked"&&!p.hostedVerified&&!p.licenseRedistributionApproved&&p.independentReview==="pending"&&p.result===null,"scope");
 check(exact(p.criteria.viewports,[{width:1280,height:900},{width:1920,height:1080}])&&exact(p.criteria.orders,["reference-first","candidate-first"])&&p.criteria.target==="en/publications"&&p.criteria.samplesPerContext===4&&p.criteria.contextsPerSidePerViewport===2&&p.criteria.pixelTolerance===0&&p.criteria.exactPngHash&&p.criteria.mask==="iframe-only"&&p.criteria.fixedSamplesWithoutSelection&&!p.criteria.fullApproval,"criteria");
 for(const [f,h] of Object.entries(p.pins)){const a=path.resolve(root,f);check(a.startsWith(root+path.sep)&&fs.lstatSync(a).isFile()&&fs.realpathSync(a)===a,"path:"+f);const b=fs.readFileSync(a);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin:"+f);}
 return {stage:p.stage,decision:"NO_GO"};
}
async function inspectFonts(page,viewport){
 let cdp;
 try{
  const hit=await page.evaluate(({x,y})=>Array.from(document.querySelectorAll("#lcm-navigation button")).indexOf(document.elementFromPoint(x,y)?.closest("button")),locality.coordinates(viewport)[0]);
  if(hit<0)return {available:false,reason:"navigation-button-not-hit"};
  cdp=await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");await cdp.send("CSS.enable");
  const {root}=await cdp.send("DOM.getDocument"),{nodeIds}=await cdp.send("DOM.querySelectorAll",{nodeId:root.nodeId,selector:"#lcm-navigation button"});
  if(!nodeIds[hit])return {available:false,reason:"node-not-found"};
  const {fonts}=await cdp.send("CSS.getPlatformFontsForNode",{nodeId:nodeIds[hit]});
  return {available:true,buttonIndex:hit,fonts:fonts.map(f=>({familyName:f.familyName,postScriptName:f.postScriptName??null,isCustomFont:f.isCustomFont,glyphCount:f.glyphCount}))};
 }catch{return {available:false,reason:"platform-font-query-unavailable"};}
 finally{if(cdp)await cdp.detach().catch(()=>{});}
}
async function sample(page,viewport){
 // Same loading readiness and pointer as the historical test. No stable-pair selection.
 await page.mouse.move(0,0);
 const imageState=await page.evaluate(async()=>{
  const imgs=[...document.images];for(const i of imgs)i.loading="eager";
  const settle=async i=>{try{await i.decode();}catch{await new Promise(resolve=>requestAnimationFrame(resolve));try{await i.decode();}catch{}}};
  await Promise.all(imgs.map(settle));await document.fonts.ready;
  window.scrollTo(0,0);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return {images:imgs.length,decoded:imgs.filter(i=>i.complete&&i.naturalWidth>0).length,scrollX:scrollX,scrollY:scrollY};
 });
 check(imageState.images===imageState.decoded&&imageState.scrollX===0&&imageState.scrollY===0,"image-or-scroll");
 const options={animations:"disabled",caret:"hide",mask:[page.locator("iframe")],maskColor:"#d1d5db",timeout:15000},shots=[];
 for(let i=0;i<p.criteria.samplesPerContext;i++){
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const png=await page.screenshot(options),point=await locality.inspect(page,viewport);
  check(exact(point.viewport,[viewport.width,viewport.height])&&exact(point.scroll,[0,0])&&point.fonts==="loaded","capture-state");
  shots.push({index:i+1,hash:sha(png),png,point});
 }
 const platformFonts=await inspectFonts(page,viewport);
 return {imageState,platformFonts,shots};
}
function pairPlan(records){
 check(records.length===4&&exact(records.map(r=>[r.order,r.side]),[["reference-first","reference"],["reference-first","candidate"],["candidate-first","candidate"],["candidate-first","reference"]]),"context-order");
 const batch=records.map(r=>r.shots);
 check(batch.every(b=>b.length===4&&b.every((s,i)=>s.index===i+1&&typeof s.hash==="string"&&/^[a-f0-9]{64}$/.test(s.hash))),"samples");
 const pairs=[],make=(kind,a,i,b,j)=>pairs.push({kind,a:{context:a,index:i+1,hash:batch[a][i].hash},b:{context:b,index:j+1,hash:batch[b][j].hash},equal:batch[a][i].hash===batch[b][j].hash});
 for(let a=0;a<4;a++)for(let i=0;i<3;i++)make("same-page",a,i,a,i+1);
 for(let i=0;i<4;i++){make("same-distribution",0,i,3,i);make("same-distribution",1,i,2,i);make("different-distributions",0,i,1,i);make("different-distributions",3,i,2,i);}
 return pairs;
}
async function compare(page,viewport,records){
 check(p.criteria.viewports.some(v=>exact(v,viewport)),"viewport");const pairs=pairPlan(records);
 for(const pair of pairs){if(!pair.equal){const a=records[pair.a.context].shots[pair.a.index-1],b=records[pair.b.context].shots[pair.b.index-1];pair.pixels=await diagnostics.decodeDiff(page,a.png,b.png);}}
 const kinds=["same-page","same-distribution","different-distributions"];
 const results=Object.fromEntries(kinds.map(k=>{const r=pairs.filter(x=>x.kind===k);return [k,{pairs:r.length,matching:r.filter(x=>x.equal).length,different:r.filter(x=>!x.equal).length}];}));
 check(results["same-page"].pairs===12&&results["same-distribution"].pairs===8&&results["different-distributions"].pairs===8,"pair-coverage");
 const contexts=records.map(({order,side,shots,platformFonts,imageState})=>({order,side,platformFonts,imageState,hashes:shots.map(s=>s.hash),pointStable:shots.every(s=>exact(s.point,shots[0].point)),point:shots[0].point}));
 return {viewport,contexts,results,differences:pairs.filter(x=>!x.equal),passed:pairs.every(x=>x.equal)};
}
function summarize(rows){
 check(exact(rows.map(r=>r.viewport),p.criteria.viewports),"viewport-coverage");
 const results={};for(const [k,n] of [["same-page",12],["same-distribution",8],["different-distributions",8]]){check(rows.every(r=>r.results[k]?.pairs===n&&Number.isInteger(r.results[k].matching)&&r.results[k].matching>=0&&r.results[k].matching+r.results[k].different===n),"pair-coverage");results[k]={pairs:n*2,matching:rows.reduce((s,r)=>s+r.results[k].matching,0),different:rows.reduce((s,r)=>s+r.results[k].different,0)};}
 return {samples:32,contexts:8,results,passed:Object.values(results).every(r=>r.different===0),fullVisualApproval:false,decision:"NO_GO"};
}
module.exports={verifyPlan,sample,pairPlan,compare,summarize};
