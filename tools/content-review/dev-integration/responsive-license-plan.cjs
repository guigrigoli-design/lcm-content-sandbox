"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8o5-responsive-license.json"),{verifyPlan}=require("./public-vendor-pins.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),check=(v,w)=>{if(!v)throw Error("RESPONSIVE_LICENSE_BLOCKED:"+w);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function blob(file){
 const f=path.join(root,file);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"file");const b=fs.readFileSync(f);return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
}
function verifyResponsivePlan({mode,configuredMarker,manifest=p}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&same(manifest,p),"scope");
 check(p.decision==="NO_GO"&&p.deployment==="blocked"&&!p.licenseRedistributionApproved&&!p.mediaBytesCommitted&&!p.hostedVerified&&p.result===null&&p.independentReview==="pending","decision");
 verifyPlan({mode:"local-test",configuredMarker:"03g8o4-pinned-vendor-local-only"});
 check(blob("tools/content-review/dev-integration/local-public-assets-pinned.cjs")===p.source.builderBlob&&blob("docs/03g8o4-vendor-integrity.json")===p.source.integrityManifestBlob,"source");
 check(p.licenses.length===3&&p.licenses.every(x=>blob(x.localPath)===x.gitBlob&&x.state==="source-text-recovered-not-release-approved"),"licenses");
 check(same(p.viewports,[{width:390,height:844},{width:768,height:1024},{width:1280,height:900},{width:1920,height:1080}])&&same(p.languages,["pt","en","es"])&&p.expected.domPairs===168&&p.expected.geometryPairs===36&&p.expected.screenshotPairs===36,"coverage");
 return {stage:p.stage,licenseTexts:3,viewports:4,redistributionApproved:false,decision:"NO_GO"};
}
function compareVisual(reference,candidate,expected){
 const keys=Object.keys(reference).sort();check(keys.length===expected&&same(keys,Object.keys(candidate).sort()),"visual-coverage");
 const differences=keys.filter(k=>reference[k]!==candidate[k]);
 return {pairs:keys.length,matching:keys.length-differences.length,differences};
}
module.exports={verifyResponsivePlan,compareVisual};
