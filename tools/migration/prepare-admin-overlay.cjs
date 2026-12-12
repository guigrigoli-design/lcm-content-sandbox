"use strict";
// Private local overlay, not an independently deployable distribution.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const {compose}=require("./compose-admin-local.cjs");
const plan=require("./admin-overlay-plan.json");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b);
function prepareOverlay({read,inventory=plan}){
 assert.equal(inventory.kind,"lcm-local-admin-overlay-v1");assert.equal(inventory.deployEnabled,false);
 const source=new Map(),target=new Map(),files=new Map();
 for(const e of inventory.items){
  assert(["source","target"].includes(e.side)&&/^[a-zA-Z0-9_./-]+$/.test(e.path)&&!e.path.startsWith("/")&&!e.path.split("/").includes("..")&&/^[a-f0-9]{40}$/.test(e.blob),"INVALID_PLAN");
  const map=e.side==="source"?source:target;assert(!map.has(e.path),"DUPLICATE_SOURCE");
  const bytes=read(e.side,e.path);assert(Buffer.isBuffer(bytes)&&bytes.length<=2*1024*1024&&blob(bytes)===e.blob,"BLOB_MISMATCH:"+e.path);
  map.set(e.path,bytes);
  if(e.output){assert(e.side==="source"&&/^lcm-admin\/[a-z-]+\.(?:js|css)$/.test(e.output)&&!files.has(e.output)&&!/(fixture|simulation|serve)/i.test(e.output),"DISALLOWED_OUTPUT");files.set(e.output,bytes);}
 }
 const moduleBytes=source.get("tools/migration/compose-admin-local.cjs");
 assert(moduleBytes&&blob(fs.readFileSync(require.resolve("./compose-admin-local.cjs")))===blob(moduleBytes),"COMPOSER_MISMATCH");
 const r=compose({html:decode(target.get("auth-dev.html")),controller:decode(target.get("js/auth-dev-page.js")),fragment:decode(source.get("tools/admin-center/institutional-panel.html")),mode:"local-test"});
 assert.deepEqual([...files.keys()].sort(),["lcm-admin/panel.css",...r.assets.map(a=>"lcm-admin/"+a+".js")].sort(),"ASSET_SET_MISMATCH");
 files.set("auth-dev.html",Buffer.from(r.html));files.set("js/auth-dev-page.js",Buffer.from(r.controller));
 return {files,report:{kind:inventory.kind,sourceRevision:inventory.sourceRevision,targetRevision:inventory.targetRevision,outputFiles:files.size,deployEnabled:false,completeDistribution:false,sha256:Object.fromEntries([...files].map(([p,b])=>[p,createHash("sha256").update(b).digest("hex")]))}};
}
function local(root,rev){
 const cwd=path.resolve(root),git=args=>execFileSync("git",args,{cwd,encoding:"buffer",maxBuffer:4*1024*1024,stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"}});
 assert(/^[a-f0-9]{40}$/.test(rev));assert.equal(git(["rev-parse","--verify",rev+"^{commit}"]).toString().trim(),rev);
 return file=>git(["cat-file","blob",rev+":"+file]);
}
function run(sourceRoot,targetRoot){
 const source=local(sourceRoot,plan.sourceRevision),target=local(targetRoot,plan.targetRevision);
 const {files,report}=prepareOverlay({read:(side,p)=>(side==="source"?source:target)(p)});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-local-admin-overlay-"));
 try{
  for(const [p,b] of files){const dest=path.join(dir,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b,{flag:"wx",mode:0o600});}
  fs.writeFileSync(path.join(dir,"overlay-report.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
 return {...report,outputDirectory:dir};
}
module.exports={prepareOverlay,blob};
if(require.main===module){try{assert.equal(process.argv.length,4,"USAGE");console.log(JSON.stringify(run(process.argv[2],process.argv[3]),null,2));}catch{console.error("LOCAL_OVERLAY_UNCONFIRMED");process.exitCode=1;}}
