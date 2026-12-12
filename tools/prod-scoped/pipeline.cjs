"use strict";
// Local-only candidate for replacing managed Builds. No upload/deploy entry point.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{spawnSync}=require("node:child_process");
const REV="1d04d278528f770bf098d28b4e778600e14f3c6b",WORKER="lcm-eceme-prod",DEV="lcm-eceme-dev",CONFIG="wrangler.auth-release.jsonc",DIST="dist-auth-release",AUTH="https://fskzxgkvblyltxkkjmqs.supabase.co",WRANGLER="4.171.1";
const sha=b=>createHash("sha256").update(b).digest("hex"),uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s),hex=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function configCheck(c){assert.deepEqual(c,{name:WORKER,compatibility_date:"2026-12-07",assets:{directory:"./"+DIST,not_found_handling:"none"}},"PROD_CONFIG_CHANGED");}
function keyCheck(k){assert(typeof k==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(k)&&!k.includes("SYNTHETIC_TEST_ONLY"),"PROD_PUBLIC_KEY_REQUIRED");}
function authCheck(c,k){keyCheck(k);assert.deepEqual({url:c.url,publishableKey:c.publishableKey,environment:c.environment,presentation:c.presentation,invitesEnabled:c.invitesEnabled},{url:AUTH,publishableKey:k,environment:"production-candidate",presentation:"institutional",invitesEnabled:false},"PROD_AUTH_CONFIG_CHANGED");}
function environment(env,key){
 keyCheck(key);
 // Allow only OS/process necessities. Never inherit Cloudflare credentials, NODE_OPTIONS,
 // npm config overrides, deployment flags, or other LCM settings.
 const allow=new Set(["path","pathext","systemroot","windir","comspec","temp","tmp","home","userprofile","appdata","localappdata","programfiles","programfiles(x86)","programdata","homedrive","homepath","systemdrive","username","lang","lc_all","tz"]);
 const out=Object.fromEntries(Object.entries(env).filter(([k])=>allow.has(k.toLowerCase())));
 return {...out,WRANGLER_SEND_METRICS:"false",LCM_WORKER_PROFILE:"authenticated",LCM_RELEASE_BUILD:"explicit-candidate-only",LCM_PROD_PUBLISHABLE_KEY:key};
}
function inventory(dir){
 assert(fs.lstatSync(dir).isDirectory()&&!fs.lstatSync(dir).isSymbolicLink(),"DIST_REQUIRED");
 const files=[];
 function walk(d,prefix=""){for(const e of fs.readdirSync(d,{withFileTypes:true})){
  const p=prefix+e.name,full=path.join(d,e.name);
  assert(/^[A-Za-z0-9_.\/ -]+$/.test(p)&&!e.isSymbolicLink(),"UNSAFE_ASSET");
  if(e.isDirectory())walk(full,p+"/");else{assert(e.isFile(),"UNSAFE_ASSET");files.push([p,sha(fs.readFileSync(full))]);}
 }}
 walk(dir);files.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 assert(files.length>0&&files.some(x=>x[0]==="js/auth-dev-config.js"),"EMPTY_OR_INVALID_DIST");
 return {count:files.length,digest:sha(JSON.stringify(files))};
}
function receipt(root,key){
 configCheck(JSON.parse(fs.readFileSync(path.join(root,CONFIG),"utf8")));
 const config=fs.readFileSync(path.join(root,DIST,"js/auth-dev-config.js"),"utf8").match(/^window\.LCM_DEV_AUTH=Object\.freeze\((\{[^\n]+\})\);\n$/);
 assert(config,"AUTH_CONFIG_UNCONFIRMED");authCheck(JSON.parse(config[1]),key);
 const i=inventory(path.join(root,DIST));
 return {kind:"lcm-prod-scoped-preparation-v1",revision:REV,worker:WORKER,config:CONFIG,configDigest:sha(fs.readFileSync(path.join(root,CONFIG))),assetCount:i.count,assetDigest:i.digest,uploadEnabled:false,promotionEnabled:false};
}
function source(root,runGit,{fresh=false}={}){
 const get=(...a)=>runGit(a).trim();
 assert.equal(get("rev-parse","HEAD"),REV,"SOURCE_REVISION_CHANGED");
 assert.equal(path.resolve(get("rev-parse","--show-toplevel")).toLowerCase(),path.resolve(root).toLowerCase(),"SOURCE_ROOT_CHANGED");
 assert(/^(?:https:\/\/github\.com\/|git@github\.com:)guigrigoli-design\/lcm-eceme(?:\.git)?$/.test(get("config","--get","remote.origin.url")),"SOURCE_ORIGIN_CHANGED");
 assert.equal(get("status","--porcelain","--untracked-files=all"),"","SOURCE_NOT_CLEAN");
 if(fresh)assert.equal(get("clean","-ndx"),"","FRESH_PRIVATE_WORKTREE_REQUIRED");
}
function prepare(root,out,key,{env=process.env,run=spawnSync}={}){
 assert.equal(process.versions.node.split(".")[0],"22","NODE_22_REQUIRED");
 root=path.resolve(root);out=path.resolve(out);
 const rel=path.relative(root,out);assert(rel.startsWith(".."+path.sep)||path.isAbsolute(rel),"RECEIPT_MUST_BE_OUTSIDE_SOURCE");
 assert(!fs.existsSync(out),"RECEIPT_ALREADY_EXISTS");
 const e=environment(env,key);
 const invoke=(cmd,args,options={})=>{
  const r=run(cmd,args,{cwd:root,env:e,stdio:"inherit",...options});
  assert(!r.error&&r.status===0,"LOCAL_STEP_FAILED");return r.stdout;
 };
 const git=args=>invoke("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"]});
 source(root,git,{fresh:true});
 configCheck(JSON.parse(fs.readFileSync(path.join(root,CONFIG),"utf8")));
 invoke("npm",["ci","--ignore-scripts","--no-audit","--no-fund"],{shell:process.platform==="win32"});
 invoke(process.execPath,["scripts/worker-pipeline.cjs","build"]);
 invoke(process.execPath,["scripts/worker-pipeline.cjs","dry-run"]);
 source(root,git);
 const r=receipt(root,key);fs.writeFileSync(out,JSON.stringify(r,null,2)+"\n",{flag:"wx",mode:0o600});return r;
}
function activeCheck(r,id){assert(uuid(id)&&r?.success===true,"ACTIVE_UNCONFIRMED");const a=r.result?.deployments?.[0]?.versions;assert(Array.isArray(a)&&a.length===1&&a[0].version_id===id&&a[0].percentage===100,"ACTIVE_CHANGED");}
function verifyReceipt(r,actual){
 assert(r?.kind==="lcm-prod-scoped-preparation-v1"&&r.revision===REV&&r.worker===WORKER&&r.config===CONFIG&&hex(r.configDigest)&&hex(r.assetDigest)&&Number.isSafeInteger(r.assetCount)&&r.assetCount>0&&r.uploadEnabled===false&&r.promotionEnabled===false&&same(r,actual),"RECEIPT_MISMATCH");
}
async function reviewScope({accountId,expectedActive,expectedSubdomain,deniedWorkers,request}){
 assert(/^[a-f0-9]{32}$/.test(accountId||"")&&uuid(expectedActive)&&typeof request==="function","REVIEW_CONFIG_REQUIRED");
 assert(expectedSubdomain&&typeof expectedSubdomain.enabled==="boolean"&&typeof expectedSubdomain.previews_enabled==="boolean","SUBDOMAIN_BASELINE_REQUIRED");
 assert(Array.isArray(deniedWorkers)&&deniedWorkers.includes(DEV)&&deniedWorkers.every(x=>typeof x==="string"&&/^[a-z0-9-]+$/.test(x)&&x!==WORKER)&&new Set(deniedWorkers).size===deniedWorkers.length,"DENIED_WORKERS_REQUIRED");
 const api="https://api.cloudflare.com/client/v4/accounts/"+accountId;
 async function get(p){return request(api+p,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});}
 async function ok(p){const r=await get(p);assert(r.status===200&&!r.redirected,"READ_UNCONFIRMED");const d=await r.json();assert(d.success===true,"READ_UNCONFIRMED");return d;}
 const v=await ok("/tokens/verify");assert.equal(v.result?.status,"active","TOKEN_INACTIVE");
 const w="/workers/scripts/"+WORKER;
 activeCheck(await ok(w+"/deployments"),expectedActive);
 const sub=(await ok(w+"/subdomain")).result;
 assert(sub?.enabled===expectedSubdomain.enabled&&sub?.previews_enabled===expectedSubdomain.previews_enabled,"SUBDOMAIN_CHANGED");
 for(const n of deniedWorkers){const r=await get("/workers/scripts/"+n+"/deployments");assert(r.status===403&&!r.redirected,"SCOPE_NOT_CONFIRMED");}
 return {tokenActive:true,worker:WORKER,activeUnchanged:true,subdomainUnchanged:true,deniedCount:deniedWorkers.length,accessPolicyRequiresIndependentReview:true,uploadEnabled:false,promotionEnabled:false};
}
module.exports={REV,WORKER,CONFIG,DIST,WRANGLER,configCheck,authCheck,environment,inventory,receipt,source,prepare,activeCheck,verifyReceipt,reviewScope};
if(require.main===module){
 try{assert(process.argv.length===5&&process.argv[2]==="prepare","USAGE: prepare PRIVATE_WORKTREE PRIVATE_RECEIPT");const r=prepare(process.argv[3],process.argv[4],process.env.LCM_PROD_PUBLISHABLE_KEY);console.log(JSON.stringify(r,null,2));}
 catch(e){console.error("PROD_PREPARATION_UNCONFIRMED",e.code==="ERR_ASSERTION"&&/^[A-Z_]+$/.test(e.message)?e.message:"LOCAL_CHECK_FAILED");process.exitCode=1;}
}
