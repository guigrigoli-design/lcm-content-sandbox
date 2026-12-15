"use strict";
// Public Git object acquisition occurs in a separate CI preparation step.
// This verifier requires an isolated Linux network namespace and reads only pinned assets.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{createHash}=require("node:crypto"),{createRequire}=require("node:module");
const plan=require("../../../docs/03g8h-public-homologation.json");
const sourcePlan=require("../../../docs/03g8a-public-reconciliation.json"),pins=require("../../../docs/03g8b-public-asset-pins.json");
const {verifyCandidate}=require("./candidate-evidence.cjs"),{prepareFromLocalGit}=require("./public-reconciliation.cjs"),{browserRegression}=require("./public-browser-regression.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),sha=b=>createHash("sha256").update(b).digest("hex");
const check=(v,w)=>{if(!v)throw Error("PUBLIC_HOMOLOGATION_BLOCKED:"+w);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function scope({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&plan.deployment==="blocked"&&plan.result===null&&!plan.hostedVerified,"scope");
}
function digestDistribution(bundle){
 check(bundle.summary?.deployment==="blocked"&&same([...bundle.paths].sort(),Object.keys(pins.blobs).sort()),"paths");
 const before=[],after=[],changed=[];
 for(const p of [...bundle.paths].sort()){
  const a=bundle.readOriginal(p),b=bundle.readAsset(p);
  check(Buffer.isBuffer(a)&&Buffer.isBuffer(b)&&a.length>0&&b.length>0,"bytes");
  check(createHash("sha1").update("blob "+a.length+"\0").update(a).digest("hex")===pins.blobs[p],"source-pin");
  before.push([p,a.length,sha(a)]);after.push([p,b.length,sha(b)]);
  if(!a.equals(b))changed.push(p);
 }
 check(same(changed,[...plan.expected.changed].sort()),"changed");
 return {assets:before.length,changed,baselineSha256:sha(JSON.stringify(before)),candidateSha256:sha(JSON.stringify(after)),digestSchema:"sha256-json-sorted-path-byteLength-sha256-v1"};
}
function validateResult(r){
 const e=plan.expected;
 check(r.assets===e.assets&&r.buckets===e.buckets&&r.renderComparisons===e.vm&&r.browserComparisons===e.browser&&r.languages===e.languages&&same(r.changed,e.changed)&&r.counts?.publications===e.publications&&r.counts?.researchers===e.researchers&&r.counts?.students===e.students&&r.counts?.loggedIn===false&&r.legacyLoginDisabled===true&&r.deployment==="blocked"&&r.mode==="native-node-vm"&&r.browser==="chromium-offline-functional"&&r.externalResources==="blocked-except-local-pinned-alpine"&&r.visualLayoutVerified===false,"result");
}
async function run(options){
 scope(options);
 check(process.env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_PUBLIC_HOMOLOGATION_CI==="yes"&&process.platform==="linux"&&process.versions.node.startsWith("22."),"ci");
 check(Object.values(os.networkInterfaces()).flat().every(x=>x.internal),"network-namespace");
 const directory=path.join(process.env.RUNNER_TEMP||"","lcm-public-site");
 check(path.isAbsolute(directory)&&fs.realpathSync(directory)===directory&&!directory.startsWith(root+"/")&&directory!==root,"separate-source");
 verifyCandidate({mode:"local-test",configuredMarker:"03g8g-documentary-only"});
 check(plan.source.commit===sourcePlan.source.commit&&plan.source.commit===pins.sourceCommit,"commit");
 for(const [p,h] of [["package.json",plan.source.packageBlob],["package-lock.json",plan.source.lockBlob]]){
  const f=path.join(directory,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"dependency-file");
  const b=fs.readFileSync(f);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"dependency-pin");
 }
 console.log("PUBLIC_HOMOLOGATION_STAGE assembly");
 const bundle=prepareFromLocalGit({mode:"local-test",configuredMarker:sourcePlan.stage,sourceDirectory:directory});
 const digests=digestDistribution(bundle);
 const requireLocal=createRequire(path.join(directory,"package.json"));
 for(const [p,v] of [["alpinejs",plan.source.alpine],["@playwright/test",plan.source.playwright],["playwright",plan.source.playwright],["playwright-core",plan.source.playwright]]){
  check(requireLocal(p+"/package.json").version===v,"dependency-version");
  check(fs.realpathSync(requireLocal.resolve(p+"/package.json")).startsWith(directory+"/node_modules/"),"dependency-resolution");
 }
 const alpine=fs.readFileSync(path.join(path.dirname(requireLocal.resolve("alpinejs/package.json")),"dist/cdn.min.js"));
 const {chromium}=requireLocal("@playwright/test");
 console.log("PUBLIC_HOMOLOGATION_STAGE native-vm-and-chromium");
 const browser=await chromium.launch({headless:true,args:["--disable-background-networking"]});
 let result;
 try{result=await browserRegression(bundle,browser,alpine);}finally{await browser.close();}
 validateResult(result);
 return {stage:plan.stage,commit:plan.source.commit,...digests,counts:result.counts,buckets:result.buckets,languages:result.languages,vm:result.renderComparisons,browser:result.browserComparisons,legacyLoginDisabled:true,alpine:plan.source.alpine,playwright:plan.source.playwright,alpineSha256:sha(alpine),networkNamespace:true,visualLayoutVerified:false,hostedVerified:false,deployment:"blocked"};
}
module.exports={scope,digestDistribution,validateResult,run};
if(require.main===module)run({mode:"local-test",configuredMarker:plan.stage}).then(r=>console.log("PUBLIC_HOMOLOGATION_EVIDENCE "+JSON.stringify(r)),e=>{console.error("PUBLIC_HOMOLOGATION_BLOCKED");process.exitCode=1;});
