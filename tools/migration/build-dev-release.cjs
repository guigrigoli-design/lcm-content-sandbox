"use strict";
// Run ONLY inside the private stage after npm ci --ignore-scripts.
// No upload, Wrangler command, credential handling beyond DEV publishable key, or network request.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process"),{createHash}=require("node:crypto");
const root=__dirname,origin="https://myfgimscxvczmkhxunij.supabase.co",sha=b=>createHash("sha256").update(b).digest("hex");
const safe=p=>typeof p==="string"&&/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.startsWith("/")&&!p.split("/").some(x=>!x||x==="."||x==="..");
function walk(dir,prefix=""){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{assert(!e.isSymbolicLink(),"SYMLINK");const p=prefix+e.name;return e.isDirectory()?walk(path.join(dir,e.name),p+"/"):[p];});}
function run(){
 const plan=JSON.parse(fs.readFileSync(path.join(root,"dev-build-input.json")));
 const c=JSON.parse(fs.readFileSync(path.join(root,"wrangler.dev.json")));
 assert.equal(plan.kind,"lcm-dev-build-input-v1");assert.match(plan.snapshotDigest,/^[a-f0-9]{64}$/);
 assert.equal(c.name,"lcm-eceme-dev");assert.equal(c.main,"worker-dev.mjs");assert.equal(c.assets.directory,"./dist-auth-preview");assert.equal(c.workers_dev,true);assert.equal(c.preview_urls,false);assert.deepEqual(c.assets.run_worker_first,["/api","/api/*"]);assert(!c.routes&&!c.route&&!c.account_id);
 const key=process.env.LCM_DEV_PUBLISHABLE_KEY;assert(typeof key==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key),"DEV_PUBLISHABLE_KEY_REQUIRED");
 const env={...process.env,LCM_PREVIEW_MODE:"development",LCM_PREVIEW_URL:origin,LCM_PREVIEW_PUBLIC_KEY:key,LCM_PREVIEW_INVITES:"false",LCM_PREVIEW_PRESENTATION:"institutional"};
 // Do not reuse PROD pipeline; only the previously reviewed static/preview build.
 for(const p of ["scripts/build-auth-preview.cjs","scripts/test-auth-preview-dist.cjs"]){const r=spawnSync(process.execPath,[p],{cwd:root,env,stdio:"inherit"});assert.equal(r.status,0,"DEV_BUILD_FAILED");}
 const dist=path.join(root,"dist-auth-preview"),before=walk(dist);
 assert(!before.some(p=>p.startsWith("lcm-admin/")||p.startsWith("private-")||p.startsWith("api/")),"UNEXPECTED_BASE_ASSET");
 const files=Object.keys(plan.overlay);
 assert(files.every(p=>safe(p)&&(/^(auth-dev\.html|js\/auth-dev-page\.js|lcm-admin\/[a-z-]+\.(js|css))$/.test(p))),"OVERLAY_PATH");
 assert.deepEqual(walk(path.join(root,"private-overlay")).sort(),files.sort(),"OVERLAY_INVENTORY");
 for(const p of files){const b=fs.readFileSync(path.join(root,"private-overlay",p));assert.equal(sha(b),plan.overlay[p],"OVERLAY_HASH");const dest=path.join(dist,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b);}
 assert.deepEqual(walk(dist).sort(),[...new Set([...before,...files])].sort(),"DEV_ASSET_INVENTORY");
 const config=fs.readFileSync(path.join(dist,"js/auth-dev-config.js"),"utf8"),headers=fs.readFileSync(path.join(dist,"_headers"),"utf8");
 assert(config.includes('"environment":"development"')&&config.includes('"invitesEnabled":false')&&config.includes(origin)&&!config.includes("fskzxgkvblyltxkkjmqs"),"DEV_AUTH_CONFIG");
 assert(headers.startsWith("/*\n")&&headers.includes("noindex")&&headers.includes("no-store"),"DEV_HEADERS");
 const html=fs.readFileSync(path.join(dist,"auth-dev.html"),"utf8");assert(html.includes("Central Administrativa — DEV")&&html.includes("dev-client.js")&&!html.includes("institutional-local-client.js"),"DEV_EDITOR_CONFIG");
 console.log(JSON.stringify({status:"DEV_BUILD_READY_NOT_UPLOADED",assets:walk(dist).length,snapshotDigest:plan.snapshotDigest,writeEnabled:false,deployEnabled:false},null,2));
}
if(require.main===module){try{run();}catch(e){console.error("DEV_BUILD_UNCONFIRMED:",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}}
