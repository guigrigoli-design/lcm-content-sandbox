"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8o7-visual-diagnostics.json"),stability=require("./visual-stability.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),check=(v,w)=>{if(!v)throw Error("VISUAL_DIAGNOSTICS_BLOCKED:"+w);};
function verifyPlan({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&p.decision==="NO_GO"&&p.deployment==="blocked"&&!p.hostedVerified&&!p.licenseRedistributionApproved&&p.independentReview==="pending"&&p.result===null,"scope");
 check(p.criteria.exactPngHash&&p.criteria.pixelTolerance===0&&p.criteria.mask==="iframe-only"&&p.criteria.orders.join(",")==="reference-first,candidate-first","criteria");
 for(const [f,h] of Object.entries(p.pins)){const a=path.join(root,f);check(fs.lstatSync(a).isFile()&&fs.realpathSync(a)===a,"path");const b=fs.readFileSync(a);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin:"+f);}
 return {stage:p.stage,decision:"NO_GO"};
}
async function capture(page,options){
 // Test-only pointer normalization. Do not change site CSS, focus or pixel threshold.
 await page.mouse.move(p.criteria.pointer.x,p.criteria.pointer.y);
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 let png;
 const state=await stability.stabilize({evaluate:f=>page.evaluate(f),screenshot:async o=>{png=await page.screenshot(o);return png;}},options);
 const metadata=await page.evaluate(()=>{
  const identify=e=>e?{tag:e.tagName,id:e.id||null,classes:typeof e.className==="string"?e.className:null}:null;
  return {hover:[...document.querySelectorAll(":hover")].map(identify),focus:identify(document.activeElement),scroll:[scrollX,scrollY],fonts:document.fonts.status,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio};
 });
 return {...state,png,metadata};
}
async function decodeDiff(page,reference,candidate){
 return page.evaluate(async ([a,b])=>{
  const read=async base64=>{const img=new Image();img.src="data:image/png;base64,"+base64;await img.decode();const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0);return {w:c.width,h:c.height,pixels:ctx.getImageData(0,0,c.width,c.height).data};};
  const x=await read(a),y=await read(b);
  if(x.w!==y.w||x.h!==y.h)return {sameDimensions:false,reference:[x.w,x.h],candidate:[y.w,y.h]};
  let changed=0,minX=x.w,minY=x.h,maxX=-1,maxY=-1,maxDelta=0;
  for(let i=0;i<x.pixels.length;i+=4){
   let delta=0;for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(x.pixels[i+c]-y.pixels[i+c]));
   if(delta){changed++;const n=i/4,px=n%x.w,py=Math.floor(n/x.w);minX=Math.min(minX,px);minY=Math.min(minY,py);maxX=Math.max(maxX,px);maxY=Math.max(maxY,py);maxDelta=Math.max(maxDelta,delta);}
  }
  return {sameDimensions:true,width:x.w,height:x.h,totalPixels:x.w*x.h,changedPixels:changed,maxChannelDelta:maxDelta,bounds:changed?{x:minX,y:minY,width:maxX-minX+1,height:maxY-minY+1}:null};
 },[reference.toString("base64"),candidate.toString("base64")]);
}
function summarize(order,results){
 check(p.criteria.orders.includes(order)&&JSON.stringify(results.map(v=>v.viewport))===JSON.stringify([{width:390,height:844},{width:768,height:1024},{width:1280,height:900},{width:1920,height:1080}]),"order-or-coverage");
 check(results.every(v=>v.browserComparisons===42&&v.layoutComparisons===9&&v.screenshotComparisons===9&&Number.isInteger(v.screenshotMatches)&&v.screenshotMatches>=0&&v.screenshotMatches<=9&&v.screenshotMatches+v.visualDifferences.length===9),"viewport-coverage");
 const sum=k=>results.reduce((n,v)=>n+v[k],0);
 check(sum("browserComparisons")===168&&sum("layoutComparisons")===36&&sum("screenshotComparisons")===36,"coverage");
 const matching=sum("screenshotMatches"),differences=results.flatMap(v=>v.visualDifferences.map(key=>({viewport:v.viewport,key}))),newOverflow=results.flatMap(v=>v.newOverflow.map(key=>({viewport:v.viewport,key})));
 check(matching+differences.length===36,"consistency");
 return {order,domPairs:168,geometryPairs:36,screenshotPairs:36,matching,differences,newOverflow,passed:matching===36&&differences.length===0&&newOverflow.length===0};
}
module.exports={verifyPlan,capture,decodeDiff,summarize};
