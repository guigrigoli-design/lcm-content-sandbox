"use strict";
// Read-only. Inventory only, never a copy, build or deployment command.
const {execFileSync}=require("node:child_process"),path=require("node:path"),assert=require("node:assert/strict");
const manifest=require("./transfer-manifest.json");
function verify(m,{source,target}){
 assert.equal(m.kind,"lcm-institutional-transfer-review-v1");
 assert.equal(m.writeEnabled,false);assert.equal(m.deployEnabled,false);assert.equal(m.requiresHumanReview,true);
 const report={};
 for(const [group,items] of Object.entries(m.groups)){
  const side=group==="targetAnchors"?target:source,seen=new Set();
  for(const {path,blob} of items){
   assert(/^[a-zA-Z0-9_./-]+$/.test(path)&&!path.startsWith("/")&&!path.split("/").includes("..")&&!seen.has(path),"INVALID_PATH");seen.add(path);
   assert(/^[a-f0-9]{40}$/.test(blob),"INVALID_BLOB");
   assert.equal(side(path),blob,"BLOB_MISMATCH:"+group+":"+path);
  }
  report[group]=items.length;
 }
 const excluded=new Set(m.groups.excluded.map(x=>x.path));
 for(const g of ["browser","server","sql","migration"])for(const x of m.groups[g])assert(!excluded.has(x.path),"EXCLUDED_PATH");
 return {kind:m.kind,source:m.source.revision,target:m.target.revision,groups:report,writeEnabled:false,deployEnabled:false,requiresHumanReview:true};
}
function local(root,revision){
 const cwd=path.resolve(root),git=args=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"}}).trim();
 assert.equal(git(["rev-parse","--verify",revision+"^{commit}"]),revision);
 return file=>{const out=git(["ls-tree",revision,"--",file]),m=/^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(out);return m&&m[2]===file?m[1]:null;};
}
module.exports={verify};
if(require.main===module){
 try{assert.equal(process.argv.length,4);console.log(JSON.stringify(verify(manifest,{source:local(process.argv[2],manifest.source.revision),target:local(process.argv[3],manifest.target.revision)}),null,2));}
 catch{console.error("TRANSFER_INVENTORY_UNCONFIRMED");process.exitCode=1;}
}
