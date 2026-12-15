"use strict";
// Evidence snapshot and real composition in memory, never a hosted release or shared route dispatcher.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{createHash}=require("node:crypto");
const plan=require("../../../docs/03g8i-integrated-distribution.json"),readiness=require("../../../docs/03g7h-deployment-readiness.json"),pins=require("../../../docs/03g8b-public-asset-pins.json"),parity=require("../../../docs/03g8f-workerd-parity.json");
const {verifyCandidate}=require("./candidate-evidence.cjs"),{createSelectiveComposition}=require("./selective-composition.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),sha=b=>createHash("sha256").update(b).digest("hex");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(v,w)=>{if(!v)throw Error("INTEGRATED_DISTRIBUTION_BLOCKED:"+w);};
function verifySnapshot({mode,configuredMarker,snapshot=plan}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&snapshot.stage===configuredMarker&&same(snapshot,plan),"scope-or-drift");
 check(plan.decision==="NO_GO"&&plan.deployment==="blocked"&&plan.hostedEntrypoint===null&&plan.integratedRelease===null&&plan.authorization===null&&plan.compositionResult===null&&plan.independentReview==="pending","decision");
 check(plan.hostedPrerequisitesSatisfied===0&&plan.hostedChecksRun===0&&readiness.prerequisites.every(x=>x.state==="pending")&&readiness.acceptanceChecks.every(x=>x.state==="not-run")&&same(Object.keys(plan.gates),readiness.prerequisites.map(x=>x.id)),"gates");
 verifyCandidate({mode:"local-test",configuredMarker:"03g8g-documentary-only"});
 check(Object.keys(plan.source.delta).length===36&&plan.source.behind===0,"delta");
 for(const [p,h] of Object.entries(plan.source.delta)){
  check(/^(?:\.github\/workflows\/|docs\/|tests\/|tools\/content-review\/dev-integration\/)[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split("/").some(x=>!x||x==="."||x===".."),"path");
  const f=path.join(root,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"file");
  const b=fs.readFileSync(f);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"blob:"+p);
 }
 const e=plan.public.evidence;
 check(plan.public.conclusion==="success"&&e.commit===pins.sourceCommit&&e.assets===79&&e.buckets===10&&e.vm===45&&e.browser===42&&e.languages===3&&e.counts.publications===65&&e.counts.researchers===43&&e.counts.students===2&&!e.counts.loggedIn&&e.legacyLoginDisabled&&e.networkNamespace&&!e.hostedVerified&&!e.visualLayoutVerified&&e.deployment==="blocked","public-evidence");
 check(same(plan.private.assets,parity.reference.assets)&&plan.private.node.sha256===parity.reference.bundleSha256&&plan.private.workerd.bundleSha256===null&&plan.private.workerd.tests===123&&plan.private.workerd.assetParity,"private-evidence");
 return Object.freeze({stage:plan.stage,delta:36,publicAssets:79,privateAssets:3,hostedPrerequisitesSatisfied:0,decision:"NO_GO"});
}
function verifyProjection(publicAssets){
 check(same([...publicAssets.paths].sort(),Object.keys(pins.blobs).sort())&&publicAssets.paths.length===79,"public-paths");
 const entries=[];
 for(const p of [...publicAssets.paths].sort()){
  const b=publicAssets.readAsset(p);check(Buffer.isBuffer(b)&&b.length>0,"public-bytes");
  entries.push([p,b.length,sha(b)]);
 }
 const digest=sha(JSON.stringify(entries));
 check(digest===plan.public.evidence.candidateSha256,"public-distribution-drift");
 for(const p of ["start.mjs","review.css","/console","tools/admin-center/private-readonly/index.html","docs/03g8i-integrated-distribution.json","data_access.json"])check(publicAssets.readAsset(p)===undefined,"public-leak");
 const first=publicAssets.paths[0],copy=publicAssets.readAsset(first),hash=sha(copy);copy.fill(0);check(sha(publicAssets.readAsset(first))===hash,"defensive-copy");
 return digest;
}
async function run(options){
 verifySnapshot(options);
 check(process.env.GITHUB_REPOSITORY===plan.source.repository&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_INTEGRATED_DISTRIBUTION_CI==="yes"&&process.platform==="linux"&&process.versions.node.startsWith("22."),"ci");
 check(Object.values(os.networkInterfaces()).flat().every(x=>x.internal),"network");
 const directory=path.join(process.env.RUNNER_TEMP||"","lcm-public-site");
 check(path.isAbsolute(directory)&&fs.realpathSync(directory)===directory&&directory!==root&&!directory.startsWith(root+"/"),"separate-source");
 let identityCalls=0,adapterCalls=0;
 const result=await createSelectiveComposition({mode:"local-test",configuredMarker:"03g8c-local-only",sourceDirectory:directory,privateOptions:{
 policyRevision:"7".repeat(40),authorityId:"00000000-0000-4000-8000-000000000707",queryLinks:async()=>({rows:[]}),queryGrants:async()=>({rows:[]}),
 access:{verifyToken:async t=>{if(t!=="synthetic-composition-only")throw Error("denied");return {accessSubject:"synthetic",expiresAt:4102444800};}},
 identity:{resolve:async()=>{identityCalls++;throw Error("denied");}},readHead:async()=>"a".repeat(40),createAdapters:async()=>{adapterCalls++;throw Error("denied");}
 }});
 check(same(Object.keys(result).sort(),["handlePrivate","publicAssets","summary"])&&result.summary.deployment==="blocked"&&!result.summary.invitesEnabled&&!result.summary.mutationsEnabled&&result.summary.requiresIndependentReview,"composition");
 const publicDigest=verifyProjection(result.publicAssets),origin=result.summary.privateOrigin,hashes={};
 const req=(route,token,method="GET")=>new Request(origin+route,{method,headers:{Host:new URL(origin).host,...(token?{"cf-access-jwt-assertion":token}:{})}});
 for(const [route,expected] of Object.entries(plan.private.assets)){
  check((await result.handlePrivate(req(route))).status===403,"anonymous");
  const r=await result.handlePrivate(req(route,"synthetic-composition-only"));check(r.status===200,"admitted");
  hashes[route]=sha(Buffer.from(await r.arrayBuffer()));check(hashes[route]===expected,"private-asset-drift");
 }
 for(const route of ["/index.html","/data_publications.json","/js/content-safety.js","/docs/03g8i-integrated-distribution.json"])check((await result.handlePrivate(req(route,"synthetic-composition-only"))).status===404,"private-fallback");
 check((await result.handlePrivate(req("/console","synthetic-composition-only"))).status===405&&(await result.handlePrivate(req("/console",null,"POST"))).status===403&&identityCalls===0&&adapterCalls===0,"api-denial");
 const distributionIdentity=sha(JSON.stringify({schema:"lcm-composition-evidence-v1",public:publicDigest,privateAssets:hashes,nodeBundle:plan.private.node.sha256,workerdBundle:null}));
 return {stage:plan.stage,publicAssets:79,privateAssets:3,publicDigest,privateAssetHashes:hashes,distributionIdentity,negativePublicPaths:6,negativePrivatePaths:4,anonymousDenied:true,adapterCalls,identityCalls,networkNamespace:true,hostedVerified:false,deployable:false,deployment:"blocked"};
}
module.exports={verifySnapshot,verifyProjection,run};
if(require.main===module)run({mode:"local-test",configuredMarker:plan.stage}).then(r=>console.log("INTEGRATED_DISTRIBUTION_EVIDENCE "+JSON.stringify(r)),e=>{console.error(e.message);process.exitCode=1;});
