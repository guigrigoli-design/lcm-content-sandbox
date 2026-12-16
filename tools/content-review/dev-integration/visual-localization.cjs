"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8o8-visual-localization.json"),d=require("../../../docs/03g8q-preliminary-review-delta.json");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),check=(v,w)=>{if(!v)throw Error("VISUAL_LOCALIZATION_BLOCKED:"+w);};
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b),isHash=h=>typeof h==="string"&&/^[a-f0-9]{64}$/.test(h);
function verifyPins(pins){for(const [f,h] of Object.entries(pins)){const a=path.resolve(root,f);check(a.startsWith(root+path.sep)&&fs.lstatSync(a).isFile()&&fs.realpathSync(a)===a,"path:"+f);const b=fs.readFileSync(a);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin:"+f);}}
function verifyPlan({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&p.decision==="NO_GO"&&p.deployment==="blocked"&&p.result===null&&p.independentReview==="pending"&&!p.hostedVerified&&!p.licenseRedistributionApproved,"scope");
 check(exact(p.criteria.viewports,[{width:1280,height:900},{width:1920,height:1080}])&&exact(p.criteria.orders,["reference-first","candidate-first"])&&p.criteria.target==="en/publications"&&exact(p.criteria.coordinate,{centerOffsetX:-115,y:98,height:2})&&p.criteria.exactPngHash&&p.criteria.pixelTolerance===0&&p.criteria.mask==="iframe-only"&&!p.criteria.fullApproval,"criteria");
 check(d.decision==="NO_GO"&&d.status==="draft-incomplete"&&d.source.preliminaryCandidate===p.sourceCommit&&d.hostedPrerequisitesSatisfied===0&&d.authorization===null&&d.releaseHash===null&&d.reviewerConclusion===null&&Object.keys(d.source.delta).length===63&&d.proposedChecks.length===6&&d.proposedChecks.every(x=>x.review==="not-reviewed"),"review-delta");
 verifyPins(p.pins);verifyPins(d.source.delta);return {decision:"NO_GO",preliminaryDeltaFiles:63};
}
function coordinates(viewport){check(p.criteria.viewports.some(v=>exact(v,viewport)),"viewport");return [98,99].map(y=>({x:viewport.width/2-115,y}));}
async function inspect(page,viewport){
 const points=coordinates(viewport);
 return page.evaluate(points=>{
  const attrs=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {tag:e.tagName,id:e.id||null,classes:typeof e.className==="string"?e.className:null,rect:[r.x,r.y,r.width,r.height],font:[s.fontFamily,s.fontSize,s.fontWeight,s.fontStyle,s.lineHeight,s.letterSpacing],colors:[s.color,s.backgroundColor,s.borderBottomColor],borderBottom:[s.borderBottomWidth,s.borderBottomStyle],outline:[s.outlineWidth,s.outlineStyle,s.outlineColor],transform:s.transform,opacity:s.opacity,transition:s.transition,hover:e.matches(":hover"),focus:e.matches(":focus"),animations:e.getAnimations().map(a=>({playState:a.playState,pending:a.pending}))};};
  return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,fonts:document.fonts.status,scroll:[scrollX,scrollY],points:points.map(({x,y})=>({x,y,stack:document.elementsFromPoint(x,y).slice(0,8).map(attrs)}))};
 },points);
}
function summarize(order,results){
 check(p.criteria.orders.includes(order)&&exact(results.map(v=>v.viewport),p.criteria.viewports),"order-or-coverage");
 check(results.every(v=>v.browserComparisons===42&&v.layoutComparisons===9&&v.screenshotComparisons===9&&Number.isInteger(v.screenshotMatches)&&v.screenshotMatches>=0&&v.screenshotMatches<=9&&v.screenshotMatches+v.visualDifferences.length===9&&isHash(v.target.referenceHash)&&isHash(v.target.candidateHash)),"coverage");
 const matching=results.reduce((n,v)=>n+v.screenshotMatches,0),differences=results.flatMap(v=>v.visualDifferences.map(key=>({viewport:v.viewport,key}))),newOverflow=results.flatMap(v=>v.newOverflow.map(key=>({viewport:v.viewport,key})));
 return {order,domPairs:84,geometryPairs:18,screenshotPairs:18,matching,differences,newOverflow,passed:matching===18&&differences.length===0&&newOverflow.length===0};
}
function compareWithinOrders(trials){
 check(exact(trials.map(t=>t.summary.order),p.criteria.orders),"trial-order");
 for(const t of trials)summarize(t.summary.order,t.viewports);
 return p.criteria.viewports.map((viewport,i)=>{const a=trials[0].viewports[i].target,b=trials[1].viewports[i].target;
  return {viewport,referenceStable:a.referenceHash===b.referenceHash,candidateStable:a.candidateHash===b.candidateHash,referencePointStable:exact(a.referencePoint,b.referencePoint),candidatePointStable:exact(a.candidatePoint,b.candidatePoint),referenceHashes:[a.referenceHash,b.referenceHash],candidateHashes:[a.candidateHash,b.candidateHash]};
 });
}
module.exports={verifyPlan,coordinates,inspect,summarize,compareWithinOrders};
