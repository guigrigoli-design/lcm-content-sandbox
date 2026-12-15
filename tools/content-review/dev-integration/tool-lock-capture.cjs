"use strict";
// Capture only public registry lock metadata, not package bytes or institutional data.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const {createBom}=require("./supply-chain.cjs");
const plan=require("../../../docs/03g8k1-audit-consolidation.json");
const check=(v,w)=>{if(!v)throw Error("TOOL_LOCK_BLOCKED:"+w);};
function verifyLock(lock){
 const bom=createBom(lock,"lcm-rehearsal-tools"),direct=plan.tools.direct;
 check(lock.name==="lcm-rehearsal-tools"&&Object.keys(lock.packages[""].dependencies).length===3&&Object.entries(direct).every(([n,v])=>lock.packages[""].dependencies[n]===v&&lock.packages["node_modules/"+n]?.version===v),"direct");
 // Reject unexpected fields, secret-shaped metadata and all non-registry URLs before emitting.
 const allowed=new Set(["name","version","lockfileVersion","requires","packages","dependencies","resolved","integrity","license","dev","optional","devOptional","peer","peerDependencies","peerDependenciesMeta","optionalDependencies","bin","engines","os","cpu","libc","hasInstallScript","hasShrinkwrap","funding","url","type","inBundle","bundleDependencies","bundledDependencies","deprecated","private","workspaces"]);
 const walk=(v,key)=>{
  if(typeof v==="string"){check(!/[\r\n]|(?:token|password|secret|apikey)=|https?:\/\/[^/\s]*@/i.test(v),"metadata");return;}
  if(!v||typeof v!=="object")return;
  if(Array.isArray(v)){v.forEach(x=>walk(x,key));return;}
  for(const [k,x] of Object.entries(v)){
   check(["packages","dependencies","peerDependencies","peerDependenciesMeta","optionalDependencies","bin","engines"].includes(key)||allowed.has(k)||k==="optional","field:"+k);
   if(k==="resolved")check(typeof x==="string"&&x.startsWith("https://registry.npmjs.org/"),"registry");
   walk(x,k);
  }
 };
 walk(lock,"root");return bom.components.length;
}
function capture(file){
 check(process.env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_SUPPLY_CHAIN_CI==="yes","ci");
 const expected=path.join(fs.realpathSync(process.env.RUNNER_TEMP),"lcm-tool-audit/package-lock.json");
 check(file===expected&&fs.realpathSync(file)===file&&fs.lstatSync(file).isFile(),"path");
 const raw=fs.readFileSync(file),lock=JSON.parse(raw);check(raw.length<500000,"size");
 const packages=verifyLock(lock),encoded=raw.toString("base64"),chunks=encoded.match(/.{1,3000}/g);
 console.log("TOOL_LOCK_CAPTURE_META "+JSON.stringify({packages,bytes:raw.length,sha256:createHash("sha256").update(raw).digest("hex"),chunks:chunks.length}));
 for(let i=0;i<chunks.length;i++)console.log("TOOL_LOCK_CAPTURE_CHUNK "+i+" "+chunks[i]);
}
module.exports={verifyLock};
if(require.main===module)try{capture(process.argv[2]);}catch(e){console.error(e.message);process.exitCode=1;}
