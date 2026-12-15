"use strict";
// Documentary snapshot verifier: no GitHub calls, builds, provider access or changes.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const plan=require("../../../docs/03g8g-candidate-evidence.json");
const readiness=require("../../../docs/03g7h-deployment-readiness.json");
const inv=require("../../../docs/03g8d-integrated-inventory.json");
const publicPins=require("../../../docs/03g8b-public-asset-pins.json");
const parity=require("../../../docs/03g8f-workerd-parity.json");
const {verifyInventory}=require("./integrated-inventory.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../.."));
const check=(v,w)=>{if(!v)throw Error("CANDIDATE_EVIDENCE_BLOCKED:"+w);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function verifyCandidate({mode,configuredMarker,candidate=plan}={}){
 check(mode==="local-test"&&configuredMarker==="03g8g-documentary-only"&&candidate.stage===configuredMarker&&candidate.scope===mode,"scope");
 check(same(candidate,plan),"snapshot-drift");
 check(candidate.deployment==="blocked"&&candidate.decision==="NO_GO"&&candidate.independentReview==="pending"&&candidate.integratedRelease===null&&candidate.authorization===null,"decision");
 check(readiness.currentDecision==="NO_GO"&&readiness.target.hostedChangesAuthorized===false,"canonical-decision");
 check(candidate.source.repository==="guigrigoli-design/lcm-content-sandbox"&&candidate.source.repositoryId===1489289295&&candidate.source.comparisonBehind===0,"source");
 const delta=candidate.source.delta;
 check(Object.keys(delta).length===27,"delta");
 for(const [p,h] of Object.entries(delta)){
  check(/^(?:\.github\/workflows\/|docs\/|tests\/|tools\/content-review\/dev-integration\/)[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split("/").some(x=>!x||x===".."||x===".")&&/^[a-f0-9]{40}$/.test(h),"delta-path");
  const file=path.join(root,p);check(fs.lstatSync(file).isFile()&&fs.realpathSync(file)===file,"delta-file");
  const b=fs.readFileSync(file);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"delta-blob:"+p);
 }
 check(candidate.chain.length===6&&candidate.chain.every((x,i,a)=>x.pull===121+i&&x.base===(i?a[i-1].commit:candidate.source.base)&&x.conclusion==="success"&&x.draft&&!x.merged&&same(Object.keys(x.jobs),["sandbox-core","sandbox-workerd","sandbox-journal","sandbox-real-driver"])),"chain");
 check(same(candidate.chain.map(x=>x.core),[643,646,650,653,656,659])&&candidate.chain[5].commit===candidate.source.candidate,"core");
 check(candidate.privateNode.commit===candidate.chain[4].commit&&candidate.privateNode.run===parity.reference.run&&candidate.privateNode.sha256===parity.reference.bundleSha256&&candidate.privateNode.conclusion==="success","node-reference");
 check(candidate.privateWorkerd.commit===candidate.source.candidate&&candidate.privateWorkerd.conclusion==="success"&&candidate.privateWorkerd.integratedTests===123&&candidate.privateWorkerd.failed===0&&candidate.privateWorkerd.overlapWithOtherSuites&&candidate.privateWorkerd.assetByteParity&&candidate.privateWorkerd.bundleSha256===null&&!candidate.privateWorkerd.hostedVerified,"workerd-reference");
 check(candidate.site.main===publicPins.sourceCommit&&!candidate.site.integrated&&candidate.public.pins===Object.keys(publicPins.blobs).length&&candidate.public.realAssembly==="pending"&&candidate.public.nativeValidation==="pending"&&candidate.public.browserRenderingsPlanned===42&&candidate.public.vmRenderingsPlanned===45&&candidate.public.releaseSha256===null,"public");
 check(candidate.inventory.privateAssets===Object.keys(inv.privateAssets).length&&candidate.inventory.serverModules===Object.keys(inv.server.modules).length&&candidate.inventory.npmPackages===Object.keys(inv.npm.packages).length&&candidate.inventory.hostedEntrypoint===null,"inventory");
 check(same(candidate.prerequisites.map(x=>x.id),readiness.prerequisites.map(x=>x.id))&&candidate.prerequisites.every((x,i)=>x.canonicalState===readiness.prerequisites[i].state&&x.canonicalState==="pending"&&!x.hostedSatisfied&&x.remaining.length>0),"prerequisites");
 check(same(candidate.acceptanceChecks.map(x=>x.id),readiness.acceptanceChecks.map(x=>x.id))&&candidate.acceptanceChecks.every((x,i)=>x.hostedState===readiness.acceptanceChecks[i].state&&x.hostedState==="not-run"),"acceptance");
 verifyInventory({mode:"local-test",configuredMarker:"03g8d-inventory-only"});
 return Object.freeze({stage:plan.stage,delta:27,chain:6,core:659,integratedPrivate:123,hostedPrerequisitesSatisfied:0,hostedChecksRun:0,publicAssembly:"pending",independentReview:"pending",decision:"NO_GO",snapshotOnly:true});
}
module.exports={verifyCandidate};
if(require.main===module)process.stdout.write(JSON.stringify(verifyCandidate({mode:"local-test",configuredMarker:"03g8g-documentary-only"}),null,2)+"\n");
