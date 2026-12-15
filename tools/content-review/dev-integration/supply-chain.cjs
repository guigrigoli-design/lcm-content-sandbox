"use strict";
// Lockfile SBOM and registry advisory evidence only. No install scripts, fixes, deploy or hosted APIs.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{spawnSync}=require("node:child_process");
const plan=require("../../../docs/03g8k-supply-chain.json"),readiness=require("../../../docs/03g7h-deployment-readiness.json");
const {verifyPlan}=require("./release-boundary.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../.."));
const check=(v,w)=>{if(!v)throw Error("SUPPLY_CHAIN_BLOCKED:"+w);};
const sha=b=>createHash("sha256").update(b).digest("hex"),blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const severities=["info","low","moderate","high","critical"];
function scope({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&plan.deployment==="blocked"&&plan.decision==="NO_GO"&&!plan.automaticUpdate&&!plan.hostedVerified&&plan.auditResult===null&&readiness.currentDecision==="NO_GO"&&!readiness.target.hostedChangesAuthorized,"scope");
}
function createBom(lock,group){
 check(lock.lockfileVersion===3&&lock.packages&&lock.packages[""],"lock-format");
 const entries=Object.entries(lock.packages).filter(([k])=>k).sort(([a],[b])=>a<b?-1:a>b?1:0);
 return {bomFormat:"CycloneDX",specVersion:"1.5",version:1,metadata:{component:{type:"application",name:group,"bom-ref":"root:"+group}},components:entries.map(([p,v])=>{
  check(/^(?:node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+)(?:\/node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+)*$/i.test(p)&&typeof v.version==="string"&&!v.link&&typeof v.resolved==="string"&&v.resolved.startsWith("https://registry.npmjs.org/")&&/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(v.integrity)&&Buffer.from(v.integrity.slice(7),"base64").length===64&&typeof v.license==="string"&&v.license.length>0,"package:"+p);
  const name=p.split("node_modules/").pop();
  return {type:"library","bom-ref":p,name,version:v.version,purl:"pkg:npm/"+name.split("/").map(encodeURIComponent).join("/")+"@"+v.version,hashes:[{alg:"SHA-512",content:Buffer.from(v.integrity.slice(7),"base64").toString("hex")}],licenses:[v.license.startsWith("(")?{expression:v.license}:{license:{id:v.license}}],externalReferences:[{type:"distribution",url:v.resolved}],properties:[{name:"lcm:lockPath",value:p},{name:"lcm:dev",value:String(!!v.dev)},{name:"lcm:optional",value:String(!!v.optional)}]};
 })};
}
function verifyLock(directory,spec){
 const f=path.join(directory,spec.path);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"lock-path");
 const b=fs.readFileSync(f);check(blob(b)===spec.gitBlob,"lock-pin");
 const generated=createBom(JSON.parse(b),spec.group),stored=fs.readFileSync(path.join(root,spec.bom));
 check(generated.components.length===spec.packages&&same(generated,JSON.parse(stored)),"sbom-drift");
 const licenses={};for(const c of generated.components){const key=c.licenses[0].expression||c.licenses[0].license.id;licenses[key]=(licenses[key]||0)+1;}
 return {packages:generated.components.length,sbomSha256:sha(stored),licenses,lockSha256:sha(b)};
}
function summarizeAudit(a,exit){
 check(a&&typeof a==="object"&&!a.error&&a.auditReportVersion===2&&a.metadata?.vulnerabilities&&a.vulnerabilities&&[0,1].includes(exit),"audit-unavailable");
 const counts={};for(const s of [...severities,"total"]){const v=a.metadata.vulnerabilities[s];check(Number.isSafeInteger(v)&&v>=0,"audit-count");counts[s]=v;}
 check(severities.reduce((n,s)=>n+counts[s],0)===counts.total,"audit-total");
 const rows=Object.entries(a.vulnerabilities).map(([name,v])=>{
  check(/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(name)&&severities.includes(v.severity)&&typeof v.isDirect==="boolean","audit-row");
  return {name,severity:v.severity,direct:v.isDirect,fixAvailable:!!v.fixAvailable,advisories:[...new Set((v.via||[]).filter(x=>x&&typeof x==="object"&&Number.isSafeInteger(x.source)).map(x=>x.source))].sort((a,b)=>a-b)};
 }).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 check(rows.length===counts.total&&(exit===0||counts.total>0),"audit-rows");
 return {counts,packages:rows,securityGate:counts.high||counts.critical?"blocked-high-critical":counts.total?"review-required":"no-known-npm-findings"};
}
function run(options){
 scope(options);verifyPlan({mode:"local-test",configuredMarker:"03g8j-release-local-only"});
 check(process.env.GITHUB_REPOSITORY===plan.source.repository&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_SUPPLY_CHAIN_CI==="yes"&&process.platform==="linux"&&process.versions.node.startsWith("22."),"ci");
 const temp=fs.realpathSync(process.env.RUNNER_TEMP),site=path.join(temp,"lcm-public-site"),runtime=path.join(temp,"lcm-runtime-audit"),tools=path.join(temp,"lcm-tool-audit");
 check([site,runtime,tools].every(p=>fs.realpathSync(p)===p&&!p.startsWith(root+"/")),"directories");
 const records={runtime:verifyLock(root,plan.locks.runtime),site:verifyLock(site,plan.locks.site)};
 check(blob(fs.readFileSync(path.join(runtime,"package-lock.json")))===plan.locks.runtime.gitBlob,"runtime-copy");
 const toolLock=fs.readFileSync(path.join(tools,"package-lock.json")),tl=JSON.parse(toolLock);
 const declared=JSON.parse(fs.readFileSync(path.join(tools,"package.json"))).dependencies,locked=tl.packages[""].dependencies;
 check([declared,locked].every(d=>d&&Object.keys(d).length===Object.keys(plan.tools.direct).length&&Object.entries(plan.tools.direct).every(([n,v])=>d[n]===v))&&Object.entries(plan.tools.direct).every(([n,v])=>tl.packages["node_modules/"+n]?.version===v),"tool-versions");
 // Tool lock is resolved for this run only; no claim of historical transitive identity.
 const toolBom=createBom(tl,"lcm-rehearsal-tools");
 records.tools={packages:toolBom.components.length,lockSha256:sha(toolLock),sbomSha256:sha(JSON.stringify(toolBom)),transitiveLockCommitted:false};
 const audits={};
 for(const [name,directory] of [["runtime",runtime],["site",site],["tools",tools]]){
  const r=spawnSync("npm",["audit","--package-lock-only","--json","--ignore-scripts","--registry=https://registry.npmjs.org"],{cwd:directory,env:{PATH:process.env.PATH,HOME:temp,CI:"true",npm_config_userconfig:path.join(tools,"empty-user.npmrc"),npm_config_globalconfig:path.join(tools,"empty-global.npmrc"),npm_config_registry:"https://registry.npmjs.org"},encoding:"utf8",timeout:90000,maxBuffer:8*1024*1024});
  check(!r.error&&typeof r.stdout==="string","audit-process");
  audits[name]=summarizeAudit(JSON.parse(r.stdout),r.status);
 }
 check(blob(fs.readFileSync(path.join(runtime,"package-lock.json")))===plan.locks.runtime.gitBlob&&blob(fs.readFileSync(path.join(site,"package-lock.json")))===plan.locks.site.gitBlob&&sha(fs.readFileSync(path.join(tools,"package-lock.json")))===records.tools.lockSha256,"audit-lock-drift");
 return {stage:plan.stage,records,audits,externalBrowserResources:plan.externalBrowser.length,externalBrowserAudited:false,toolLockCommitted:false,automaticUpdate:false,hostedVerified:false,deployment:"blocked"};
}
module.exports={scope,createBom,verifyLock,summarizeAudit,run};
if(require.main===module){try{console.log("SUPPLY_CHAIN_EVIDENCE "+JSON.stringify(run({mode:"local-test",configuredMarker:plan.stage})));}catch(e){console.error(e.message);process.exitCode=1;}}
