"use strict";
// Two independent local fetch capabilities. No listener, Worker export, binding or deploy.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const plan=require("../../../docs/03g8j-release-boundary.json"),pins=require("../../../docs/03g8b-public-asset-pins.json"),readiness=require("../../../docs/03g7h-deployment-readiness.json");
const {verifySnapshot,verifyProjection}=require("./integrated-distribution.cjs");
const {createSelectiveComposition}=require("./selective-composition.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../.."));
const check=(v,w)=>{if(!v)throw Error("RELEASE_BOUNDARY_BLOCKED:"+w);};
const sha=b=>createHash("sha256").update(b).digest("hex"),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function verifyPlan({mode,configuredMarker,release=plan}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&same(release,plan),"scope-or-drift");
 check(plan.decision==="NO_GO"&&plan.deployment==="blocked"&&!plan.invitesEnabled&&!plan.editorialMutationsEnabled&&plan.independentReview==="pending"&&!plan.proposedHosted.authorized&&!plan.proposedHosted.configGenerated&&plan.proposedHosted.releaseHash===null&&!plan.institutional.reuseProdPipeline,"decision");
 check(readiness.currentDecision==="NO_GO"&&readiness.target.hostedChangesAuthorized===false&&readiness.prerequisites.every(x=>x.state==="pending"),"gates");
 verifySnapshot({mode:"local-test",configuredMarker:"03g8i-composition-local-only"});
 for(const [p,h] of Object.entries(plan.source.delta)){
  check(/^(?:docs\/|tests\/|tools\/content-review\/dev-integration\/|\.github\/workflows\/)[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split("/").some(x=>!x||x==="."||x===".."),"path");
  const f=path.join(root,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"file");const b=fs.readFileSync(f);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"blob");
 }
 return Object.freeze({stage:plan.stage,deployment:"blocked",hostedAuthorized:false,publicOrigin:plan.local.publicOrigin,privateOrigin:plan.local.privateOrigin});
}
const allowed=new Set(Object.keys(pins.blobs));
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const deny=(s)=>new Response("BLOCKED",{status:s,headers:{...headers,"Content-Type":"text/plain; charset=utf-8"}});
function publicPath(request){
 const u=new URL(request.url);
 if(u.origin!==plan.local.publicOrigin||request.headers.get("host")!==u.host||u.username||u.password||u.hash)return null;
 if(["authorization","cookie","cf-access-jwt-assertion","forwarded","x-forwarded-host","x-forwarded-proto"].some(k=>request.headers.has(k)))return null;
 const p=u.pathname==="/"?"index.html":u.pathname.slice(1);
 // Exact allowlist, no decoded aliases, no directory fallback.
 if(!allowed.has(p))return null;
 if(u.search&&(!/\.(json|png)$/.test(p)||!/^\?v=\d+$/.test(u.search)))return null;
 return p;
}
function createPublicHandler(publicAssets){
 verifyProjection(publicAssets);
 return async request=>{
  try{
   if(request.method!=="GET"&&request.method!=="HEAD")return deny(405);
   const p=publicPath(request);if(!p)return deny(404);
   const b=publicAssets.readAsset(p);
   if(!Buffer.isBuffer(b)||!b.length)return deny(503);
   const mime=p.endsWith(".json")?"application/json; charset=utf-8":p.endsWith(".js")?"text/javascript; charset=utf-8":p.endsWith(".png")?"image/png":"text/html; charset=utf-8";
   return new Response(request.method==="HEAD"?null:b,{status:200,headers:{...headers,"Content-Type":mime,"Content-Length":String(b.length)}});
  }catch{return deny(403);}
 };
}
async function createReleaseBoundary(options){
 verifyPlan(options);
 const composition=await createSelectiveComposition({mode:"local-test",configuredMarker:"03g8c-local-only",sourceDirectory:options.sourceDirectory,privateOptions:options.privateOptions});
 const publicFetch=createPublicHandler(composition.publicAssets);
 // No fallback, host switching, environment-driven providers or shared dispatcher.
 return Object.freeze({publicFetch,privateFetch:composition.handlePrivate,summary:Object.freeze({deployment:"blocked",hostedAuthorized:false,invitesEnabled:false,editorialMutationsEnabled:false})});
}
async function run(options){
 verifyPlan(options);
 const os=require("node:os");
 check(process.env.GITHUB_REPOSITORY===plan.source.repository&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_RELEASE_BOUNDARY_CI==="yes"&&process.platform==="linux"&&process.versions.node.startsWith("22.")&&Object.values(os.networkInterfaces()).flat().every(x=>x.internal),"ci");
 const directory=path.join(process.env.RUNNER_TEMP||"","lcm-public-site");
 check(path.isAbsolute(directory)&&fs.realpathSync(directory)===directory&&directory!==root&&!directory.startsWith(root+"/"),"separate-source");
 // Verify existing PROD configuration blobs by Git read only; never execute or copy them.
 const {execFileSync}=require("node:child_process");
 for(const [p,h] of Object.entries(plan.institutional.existingProdConfigs)){
  const b=execFileSync("git",["-c","protocol.allow=never","-C",directory,"cat-file","blob",plan.institutional.commit+":"+p],{env:{PATH:process.env.PATH,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ALLOW_PROTOCOL:"",GIT_CONFIG_NOSYSTEM:"1"},maxBuffer:1024*1024,timeout:10000});
  check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"institutional-pin");
 }
 let calls=0;
 const boundary=await createReleaseBoundary({...options,sourceDirectory:directory,privateOptions:{policyRevision:"7".repeat(40),authorityId:"00000000-0000-4000-8000-000000000707",queryLinks:async()=>({rows:[]}),queryGrants:async()=>({rows:[]}),access:{verifyToken:async t=>{if(t!=="synthetic-release-only")throw Error("denied");return {accessSubject:"synthetic",expiresAt:4102444800};}},identity:{resolve:async()=>{calls++;throw Error("denied");}},readHead:async()=>"a".repeat(40),createAdapters:async()=>{calls++;throw Error("denied");}}});
 const req=(o,p,method="GET",extra={})=>new Request(o+p,{method,headers:{Host:new URL(o).host,...extra}});
 const pub=plan.local.publicOrigin,priv=plan.local.privateOrigin,entries=[];
 for(const p of [...allowed].sort()){
  const r=await boundary.publicFetch(req(pub,"/"+p));check(r.status===200,"public-get");
  const b=Buffer.from(await r.arrayBuffer());entries.push([p,b.length,sha(b)]);
  const head=await boundary.publicFetch(req(pub,"/"+p,"HEAD"));check(head.status===200&&Number(head.headers.get("content-length"))===b.length&&(await head.arrayBuffer()).byteLength===0,"public-head");
 }
 check(sha(JSON.stringify(entries))===plan.composition.evidence.publicDigest,"public-digest");
 const index=await boundary.publicFetch(req(pub,"/"));check(index.status===200&&sha(Buffer.from(await index.arrayBuffer()))===entries.find(x=>x[0]==="index.html")[2],"index-alias");
 for(const p of ["/start.mjs","/review.css","/console","/data_access.json","/docs/03g8j-release-boundary.json","/unknown","/index.html?v=1"])check((await boundary.publicFetch(req(pub,p))).status===404,"public-exclusion");
 check((await boundary.publicFetch(req(pub,"/data_news.json?v=1"))).status===200,"version-query");
 check((await boundary.publicFetch(req(pub,"/","POST"))).status===405,"public-method");
 check((await boundary.publicFetch(req(pub,"/","GET",{Authorization:"Bearer synthetic"}))).status===404,"credential-isolation");
 check((await boundary.publicFetch(req(priv,"/"))).status===404&&(await boundary.privateFetch(req(pub,"/"))).status===403,"origin-isolation");
 for(const [p,h] of Object.entries(plan.composition.evidence.privateAssetHashes)){
  check((await boundary.privateFetch(req(priv,p))).status===403,"anonymous");
  const r=await boundary.privateFetch(req(priv,p,"GET",{"Cf-Access-Jwt-Assertion":"synthetic-release-only"}));check(r.status===200&&sha(Buffer.from(await r.arrayBuffer()))===h,"private-asset");
 }
 check((await boundary.privateFetch(req(priv,"/data_news.json"))).status===404&&calls===0,"private-exclusion");
 return {stage:plan.stage,publicGet:79,publicHead:79,privateAssets:3,publicNegativePaths:7,originIsolation:true,credentialIsolation:true,adapterCalls:calls,publicDigest:plan.composition.evidence.publicDigest,existingProdConfigPins:4,hostedAuthorized:false,deployable:false,deployment:"blocked"};
}
module.exports={verifyPlan,publicPath,createReleaseBoundary,run};
if(require.main===module)run({mode:"local-test",configuredMarker:plan.stage}).then(r=>console.log("RELEASE_BOUNDARY_EVIDENCE "+JSON.stringify(r)),e=>{console.error(e.message);process.exitCode=1;});
