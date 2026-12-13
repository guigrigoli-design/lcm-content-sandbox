"use strict";
// Private staging only. Read pinned Git objects and previously approved local artifacts.
// No network, npm install, Cloudflare API, Git write, deploy or promotion.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const P=require("../content-review/institutional-read-plan.json"),overlay=require("./admin-overlay-plan.json"),{composeDev}=require("./compose-admin-dev.cjs"),{assemble}=require("./prepare-dev-snapshot.cjs"),{run:verifyLocal,gitBlob}=require("./verify-local.cjs");
const SOURCE="52ec60d855f08564db9512d34c5edcb61cff3d1c",root=path.resolve(__dirname,"../..");
const polish=require("../admin-center/polish-interface.cjs");
const server=["tools/dev-worker/runtime.cjs","tools/content-review/dev-access-http.cjs","tools/content-review/dev-access-verifier.cjs","tools/content-review/dev-admin-http.cjs","tools/content-review/dev-session-verifier.cjs","tools/content-review/dev-prepared-snapshot.cjs","tools/content-review/dev-supabase-session-verifier.cjs","tools/content-review/institutional-read-plan.json","tools/content-review/admin-http.cjs","tools/content-review/gate.cjs","tools/content-review/expanded-gate.cjs","tools/content-review/ic-transfer.cjs","tools/admin-center/model.cjs",...["academic-catalog","member-catalog","research-structure","ic-catalog","institutional-content"].map(x=>"tools/"+x+"/model.cjs")];
const host=["package.json","package-lock.json","scripts/public-assets.json","scripts/build-static.cjs","scripts/build-auth-preview.cjs","scripts/test-auth-preview-dist.cjs","auth-dev.html","auth-dev.css","js/lcm-auth.js","js/auth-i18n.js","js/auth-dev-page.js"];
function git(cwd,args){return execFileSync("git",args,{cwd,encoding:"buffer",maxBuffer:64*1024*1024,stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"}});}
const safe=p=>typeof p==="string"&&/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.startsWith("/")&&!p.split("/").some(x=>!x||x==="."||x==="..");
function write(dir,p,b){assert(safe(p),"UNSAFE_STAGE_PATH");const dest=path.join(dir,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b,{flag:"wx",mode:0o600});}
function run(target,migration){
 assert.equal(process.versions.node.split(".")[0],"22","NODE_22_REQUIRED");
 const cwd=path.resolve(target),readTarget=p=>git(cwd,["cat-file","blob",P.revision+":"+p]),readSource=p=>git(root,["cat-file","blob",SOURCE+":"+p]);
 const head=()=>git(cwd,["rev-parse","--verify","refs/heads/main"]).toString().trim();
 assert.equal(head(),P.revision,"LOCAL_MAIN_CHANGED");
 assert.equal(git(root,["status","--porcelain","--untracked-files=no"]).toString().trim(),"","SANDBOX_TRACKED_CHANGES");
 const v=verifyLocal(cwd);assert.equal(v.verifiedPngBlobs,56);assert.equal(v.metadataPreservedRecords,65);
 const local=p=>fs.readFileSync(path.join(path.resolve(migration),"candidate",p));
 const s=assemble({read:readTarget,preparedPublications:local("data_publications.json")});
 const safety=local("js/content-safety.js"),renderer=local("js/modules/view_publications.js");
 assert.equal(gitBlob(safety),"84f1d1a275ba86bc79a9a6464b2c7511b32ae274","SAFETY_MISMATCH");
 assert.equal(gitBlob(renderer),"9948f72a82d36764f2d5f2e3f669d556b0151793","RENDERER_MISMATCH");
 const original=new Map(),browser=new Map();
 for(const e of overlay.items){
  const b=e.side==="source"?readSource(e.path):readTarget(e.path);
  assert.equal(gitBlob(b),e.blob,"OVERLAY_SOURCE_MISMATCH");
  original.set(e.path,b);if(e.output)browser.set(e.output,b);
 }
 const composed=composeDev({html:original.get("auth-dev.html").toString("utf8"),controller:original.get("js/auth-dev-page.js").toString("utf8"),fragment:original.get("tools/admin-center/institutional-panel.html").toString("utf8"),editor:original.get("tools/admin-center/editor.js").toString("utf8"),digest:s.snapshotDigest});
 const publicList=JSON.parse(readTarget("scripts/public-assets.json"));assert(Array.isArray(publicList)&&new Set(publicList).size===publicList.length&&publicList.every(safe),"INVALID_ASSETS");
 const dataFiles=new Map([["data_publications.json",local("data_publications.json")],["js/content-safety.js",safety],["js/modules/view_publications.js",renderer]]);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-dev-release-private-"));
 try{
  for(const p of new Set([...publicList,...host])){
   let b=dataFiles.get(p)||readTarget(p);
   if(p==="package.json"){const pkg=JSON.parse(b);delete pkg.scripts;b=Buffer.from(JSON.stringify(pkg,null,2)+"\n");}
   write(dir,p,b);
  }
  for(const p of server)write(dir,p,readSource(p));
  write(dir,"worker-dev.mjs",readSource("tools/dev-worker/worker-dev.mjs"));
  write(dir,"wrangler.dev.json",readSource("tools/dev-worker/wrangler.dev.json"));
  write(dir,"private-server/snapshot.json",Buffer.from(JSON.stringify(s)+"\n"));
  const extra=new Map([["lcm-admin/panel.css",Buffer.concat([browser.get("lcm-admin/panel.css"),Buffer.from("\n"),fs.readFileSync(path.join(root,"tools/admin-center/polished-interface.css"))])],["auth-dev.html",Buffer.from(polish.page(composed.html,{host:true}))],["js/auth-dev-page.js",Buffer.from(composed.controller)],["lcm-admin/admin-editor.js",Buffer.from(polish.editor(composed.editor))],["lcm-admin/dev-baseline.js",Buffer.from(composed.baseline)],["lcm-admin/dev-client.js",readSource("tools/admin-center/institutional-dev-client.js")],["lcm-admin/dev-transport.js",readSource("tools/admin-center/dev-transport.js")]]);
  for(const a of composed.assets){const p="lcm-admin/"+a+".js";if(!extra.has(p)){assert(browser.has(p),"MISSING_BROWSER_ASSET");extra.set(p,browser.get(p));}}
  assert.deepEqual([...extra.keys()].sort(),["auth-dev.html","js/auth-dev-page.js","lcm-admin/panel.css",...composed.assets.map(a=>"lcm-admin/"+a+".js")].sort());
  for(const [p,b] of extra)write(dir,"private-overlay/"+p,b);
  const config={kind:"lcm-dev-build-input-v1",snapshotDigest:s.snapshotDigest,sourceRevision:SOURCE,baseRevision:P.revision,overlay:Object.fromEntries([...extra].map(([p,b])=>[p,createHash("sha256").update(b).digest("hex")]))};
  write(dir,"dev-build-input.json",Buffer.from(JSON.stringify(config,null,2)+"\n"));
  write(dir,"build-dev.cjs",fs.readFileSync(path.join(__dirname,"build-dev-release.cjs")));
  assert.equal(head(),P.revision,"LOCAL_MAIN_CHANGED");
  return {status:"DEV_RELEASE_STAGED_NOT_DEPLOYED",sourceRevision:SOURCE,baseRevision:P.revision,snapshotDigest:s.snapshotDigest,publications:65,pngVerified:56,overlayFiles:extra.size,privateDirectory:dir,writeEnabled:false,deployEnabled:false};
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
module.exports={run};
if(require.main===module){try{assert.equal(process.argv.length,4,"USAGE");console.log(JSON.stringify(run(process.argv[2],process.argv[3]),null,2));}catch(e){console.error("DEV_STAGE_UNCONFIRMED:",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}}
