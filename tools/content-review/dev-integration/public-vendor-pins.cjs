"use strict";
// Pin verification for an experimental in-memory distribution. Never publish assets.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8o4-vendor-integrity.json"),ready=require("../../../docs/03g7h-deployment-readiness.json"),{digest}=require("./local-public-assets-v3.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../.."));
const check=(v,w)=>{if(!v)throw Error("VENDOR_INTEGRITY_BLOCKED:"+w);},sha=b=>createHash("sha256").update(b).digest("hex");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),sorted=a=>[...a].sort();
function verifyPlan({mode,configuredMarker,manifest=p}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&same(manifest,p),"scope");
 check(p.decision==="NO_GO"&&p.deployment==="blocked"&&p.licenseApproval===null&&!p.hostedVerified&&!p.media.bytesCommitted&&!p.media.redistributionApproved&&p.result===null&&p.independentReview==="pending"&&ready.currentDecision==="NO_GO"&&!ready.target.hostedChangesAuthorized,"decision");
 for(const [f,h] of [["tools/content-review/dev-integration/local-public-assets-v3.cjs",p.source.builderBlob],["docs/03g8o-local-public-assets.json",p.source.originalManifestBlob]]){
  const file=path.join(root,f);check(fs.realpathSync(file)===file&&fs.lstatSync(file).isFile(),"path");const b=fs.readFileSync(file);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"blob");
 }
 const e=p.publicEvidence.result;check(e.baseAssets===79&&e.candidateAssets===95&&e.changed.length===6&&e.added.length===16&&same(sorted(e.added),sorted(Object.keys(e.vendorHashes)))&&Object.values(e.vendorHashes).every(h=>/^[a-f0-9]{64}$/.test(h))&&e.browserComparisons===42&&e.layoutComparisons===9&&!e.licenseRedistributionApproved&&!e.hostedVerified&&p.privateEvidence.result.integratedTests===123,"evidence");
 return {stage:p.stage,expectedAssets:95,vendorPins:16,mediaPins:4,decision:"NO_GO"};
}
function verifyBytes(k,b,pins=p.publicEvidence.result.vendorHashes){
 check(Object.hasOwn(pins,k)&&Buffer.isBuffer(b)&&b.length>0&&sha(b)===pins[k],"asset:"+k);
 return true;
}
function verifyMedia(dir){
 check(path.isAbsolute(dir)&&fs.realpathSync(dir)===dir,"media-directory");
 const files=Object.keys(p.media.sources);
 check(same(sorted(fs.readdirSync(dir)),sorted(files)),"media-set");
 for(const f of files){const a=path.join(dir,f);check(fs.realpathSync(a)===a&&fs.lstatSync(a).isFile(),"media-path");verifyBytes(f==="news-image.jpg"?"vendor/"+f:"vendor/flags/"+f,fs.readFileSync(a));}
 return {mediaPins:files.length,bytesCommitted:false,redistributionApproved:false};
}
function verifyDistribution(b){
 const e=p.publicEvidence.result;
 check(b.baseline instanceof Map&&b.local instanceof Map&&b.baseline.size===79&&b.local.size===95,"count");
 check(digest(b.baseline)==="87d38dbea5fc1ec77ed8fada6d7c3a45f98416a710e2e31abbd033788a6446ec","baseline");
 const added=sorted([...b.local.keys()].filter(k=>!b.baseline.has(k))),changed=sorted([...b.baseline].filter(([k,v])=>!b.local.get(k)?.equals(v)).map(([k])=>k));
 check([...b.baseline.keys()].every(k=>b.local.has(k))&&same(added,e.added)&&same(changed,e.changed),"projection");
 for(const k of added)verifyBytes(k,b.local.get(k));
 check([...b.baseline].filter(([k])=>k.endsWith(".json")).every(([k,v])=>v.equals(b.local.get(k))),"editorial-json");
 check(digest(b.local)===e.distributionSha256,"distribution");
 check(same(b.licenses,e.licenseEvidence),"license-evidence-drift");
 return {assets:95,vendorPins:16,changed:6,editorialJsonUnchanged:true,distributionSha256:e.distributionSha256,licenseRedistributionApproved:false};
}
module.exports={verifyPlan,verifyMedia,verifyBytes,verifyDistribution};
if(require.main===module){try{verifyPlan({mode:"local-test",configuredMarker:p.stage});console.log("VENDOR_MEDIA_PREFLIGHT "+JSON.stringify(verifyMedia(process.argv[2])));}catch(e){console.error(e.message);process.exitCode=1;}}
