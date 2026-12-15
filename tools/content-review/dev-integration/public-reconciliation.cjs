"use strict";
// Offline-only candidate assembly from the exact local institutional Git tree.
// No network, deployment configuration, public output directory or file writes.
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const root=path.resolve(__dirname,"../../..");
const plan=require("../../../docs/03g8a-public-reconciliation.json");
const assets=require("../../../tests/fixtures/site-03g8a/public-assets.json");
const pins=require("../../../docs/03g8b-public-asset-pins.json");
const old=require("../../../tests/fixtures/site-03g8a/content-safety.cjs"),next=require("../../../js/content-safety.js");
const {candidate}=require("../../migration/prepare-approved.cjs");
const check=(ok,reason)=>{if(!ok)throw Error("PUBLIC_RECONCILIATION_BLOCKED:"+reason);};
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const read=p=>fs.readFileSync(path.join(root,p));
const key=p=>p==="data_domains.json"?"domains_info":p.slice(5,-5);
const decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b);
const png=Buffer.from([137,80,78,71,13,10,26,10]);
const dataPaths=Object.keys(plan.source.textBlobs).filter(p=>p.endsWith(".json"));
function validateTransition(before,proposedPublications){
 check(before&&typeof before==="object"&&Object.keys(before).sort().join(",")===[...dataPaths].sort().join(","),"bucket-set");
 for(const p of dataPaths)check(old.validate(key(p),before[p]),"legacy:"+p);
 const pubs=before["data_publications.json"];
 check(Array.isArray(proposedPublications)&&proposedPublications.length===pubs.length,"publication-count");
 check(pubs.every(({subarea_id,...meta},i)=>{
  const {domain_id,...other}=proposedPublications[i];
  // Order and all metadata, including counters and links, must remain intact.
  return [1,2,3].includes(domain_id)&&JSON.stringify(meta)===JSON.stringify(other);
 }),"publication-metadata");
 const after={...before,"data_publications.json":proposedPublications};
 for(const p of dataPaths){
  check(next.validate(key(p),after[p]),"target:"+p);
  const inspect=v=>{
   if(Array.isArray(v))v.forEach(inspect);
   else if(v&&typeof v==="object")for(const [k,x] of Object.entries(v)){
    if(k==="image"||k==="photo"){const local=next.localImage(x);if(local)check(assets.includes(local.split("?")[0]),"media:"+p);}
    else inspect(x);
   }
  };inspect(after[p]);
 }
 return after;
}
function prepareFromLocalGit({mode,configuredMarker,sourceDirectory}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&plan.deployment==="blocked"&&typeof sourceDirectory==="string"&&path.isAbsolute(sourceDirectory),"scope");
 check(fs.statSync(sourceDirectory).isDirectory(),"source");
 const directory=fs.realpathSync(sourceDirectory);
 // Ignore caller Git overrides, replacement objects and partial-clone lazy fetching.
 // Only cat-file and ls-tree on a pinned commit are allowed, never clone, fetch, checkout or npm.
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
 Object.assign(env,{GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ALLOW_PROTOCOL:"",GIT_TERMINAL_PROMPT:"0",GIT_OPTIONAL_LOCKS:"0",GIT_CONFIG_NOSYSTEM:"1"});
 const git=args=>execFileSync("git",["-c","protocol.allow=never","-c","core.fsmonitor=false","-C",directory,...args],{env,stdio:["ignore","pipe","pipe"],timeout:10000,maxBuffer:32*1024*1024});
 const commit=plan.source.commit;
 check(git(["cat-file","-t",commit]).toString().trim()==="commit","commit");
 const tree=new Map();
 for(const item of git(["ls-tree","-r","-z",commit]).toString("utf8").split("\0").filter(Boolean)){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(item);
  if(m){check(!tree.has(m[3]),"duplicate-tree-path");tree.set(m[3],m[2]);}
 }
 const source=p=>{
  check(tree.has(p),"regular-tree-blob:"+p);
  const bytes=git(["cat-file","blob",commit+":"+p]);
  check(blob(bytes)===tree.get(p),"tree-integrity:"+p);
  return bytes;
 };
 const list=source("scripts/public-assets.json");
 check(blob(list)===plan.source.publicManifestBlob&&blob(read("tests/fixtures/site-03g8a/public-assets.json"))===plan.source.publicManifestBlob&&JSON.stringify(JSON.parse(decode(list)))===JSON.stringify(assets),"manifest");
 check(assets.length===79&&new Set(assets).size===79&&assets.filter(p=>p.endsWith(".png")).length===56,"allowlist");
 check(blob(read("tests/fixtures/site-03g8a/content-safety.cjs"))===plan.validator.institutional,"legacy-validator");
 const replacement=read("js/content-safety.js");
 check(blob(replacement)===plan.validator.sandbox&&blob(read(plan.approvedClassification.path))===plan.approvedClassification.blob,"candidate-pin");
 check(pins.sourceCommit===commit&&pins.publicManifestBlob===plan.source.publicManifestBlob&&Object.keys(pins.blobs).length===79&&assets.every(p=>/^[a-f0-9]{40}$/.test(pins.blobs[p])),"complete-pins");
 const output=new Map(),baseline=new Map(),before={};let total=0;
 for(const p of assets){
  check(/^(?:index\.html|data_[a-z_]+\.json|[a-z0-9_-]+\.png|js\/(?:app_core|content-safety|modules\/view_[a-z_]+)\.js)$/.test(p)&&!["data_access.json","data_projects.json","js/modules/view_researcher_area.js"].includes(p),"asset");
  const b=source(p);check(blob(b)===pins.blobs[p],"independent-pin:"+p);total+=b.length;check(b.length>0&&total<=512*1024*1024,"size");
  if(p.endsWith(".png"))check(b.subarray(0,8).equals(png),"image-format");
  else check(Object.hasOwn(plan.source.textBlobs,p)&&blob(b)===plan.source.textBlobs[p],"source-pin:"+p);
  if(p.endsWith(".json"))before[p]=JSON.parse(decode(b));
  output.set(p,b);baseline.set(p,b);
 }
 const migrated=candidate(output.get("data_publications.json"));
 check(migrated.recordCount===65&&JSON.stringify(migrated.domainCounts)===JSON.stringify(plan.approvedClassification.counts),"approved-classification");
 validateTransition(before,migrated.proposedRows);
 output.set("data_publications.json",Buffer.from(JSON.stringify(migrated.proposedRows,null,2)+"\n","utf8"));
 output.set("js/content-safety.js",replacement);
 const summary=Object.freeze({mode,sourceCommit:commit,assets:output.size,changes:[...plan.changes],publicationCount:migrated.recordCount,domainCounts:migrated.domainCounts,
  deployment:"blocked",requiresIndependentReview:true});
 // Buffers are copied on retrieval. No public/remote entrypoint.
 return Object.freeze({summary,paths:Object.freeze([...output.keys()]),readAsset(p){const b=output.get(p);return b?Buffer.from(b):undefined;},readOriginal(p){const b=baseline.get(p);return b?Buffer.from(b):undefined;}});
}
module.exports={validateTransition,prepareFromLocalGit};
if(require.main===module){
 if(process.argv.length!==3)throw Error("Usage: node tools/content-review/dev-integration/public-reconciliation.cjs /absolute/local/site-repository");
 const result=prepareFromLocalGit({mode:"local-test",configuredMarker:plan.stage,sourceDirectory:process.argv[2]});
 process.stdout.write(JSON.stringify(result.summary,null,2)+"\n");
}
