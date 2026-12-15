"use strict";
// Rehearsal only: run the pinned Wrangler local fixture; no hosted account or deployment.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{spawn}=require("node:child_process"),{setTimeout:delay}=require("node:timers/promises");
const plan=require("../../../docs/03g8f-workerd-parity.json"),inventory=require("../../../docs/03g8d-integrated-inventory.json");
const {verifyInventory}=require("./integrated-inventory.cjs"),{createPrivatePackage}=require("./private-package.cjs");
const root=path.resolve(__dirname,"../../.."),origin="http://127.0.0.1:18771";
const sha=b=>createHash("sha256").update(b).digest("hex");
const check=(ok,why)=>{if(!ok)throw Error("WORKERD_PARITY_BLOCKED:"+why);};
function validateConfig(c){
 check(c&&Object.keys(c).sort().join(",")==="compatibility_date,compatibility_flags,hyperdrive,main,name,preview_urls,vars,workers_dev","config-keys");
 check(c.name==="lcm-private-browser-fixture"&&c.main==="private-browser-worker.mjs"&&c.compatibility_date===plan.fixture.compatibilityDate&&JSON.stringify(c.compatibility_flags)===JSON.stringify(["nodejs_compat"])&&c.workers_dev===false&&c.preview_urls===false&&JSON.stringify(c.vars)===JSON.stringify({LCM_REHEARSAL:"03g7g2-local-only"}),"config-scope");
 check(Array.isArray(c.hyperdrive)&&c.hyperdrive.length===6&&c.hyperdrive.every((b,i)=>Object.keys(b).sort().join(",")==="binding,id"&&b.binding===plan.fixture.bindings[i]&&b.id===String(i+1).repeat(32)),"config-bindings");
}
async function verifyReference({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&plan.deployment==="blocked"&&plan.workerdBundleHash===null&&!plan.hostedVerified,"scope");
 verifyInventory({mode:"local-test",configuredMarker:"03g8d-inventory-only"});
 const pin=(p,h)=>{const f=path.join(root,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"path");const b=fs.readFileSync(f);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin:"+p);return b.toString("utf8");};
 const code=pin(plan.fixture.entry,plan.fixture.entryBlob);
 validateConfig(JSON.parse(pin(plan.fixture.config,plan.fixture.configBlob)));
 const imports=[...code.matchAll(/\bfrom\s+"([^"]+)"/g)].map(x=>path.posix.normalize(path.posix.join("tests/integration",x[1])));
 const expected=[...inventory.server.roots,"tools/runtime-deps/node_modules/pg/lib/index.js","tests/integration/.private-browser-generated.mjs"];
 check(JSON.stringify(imports.sort())===JSON.stringify(expected.sort()),"fixture-imports");
 const pack=createPrivatePackage({mode:"local-test",configuredMarker:"03g7f5-local-only"}),assets={};
 for(const route of ["/","/start.mjs","/review.css"]){const content=await pack.loadAsset(route);check(sha(Buffer.from(content))===plan.reference.assets[route],"node-asset-hash");assets[route]=content;}
 return assets;
}
async function run(options){
 check(process.env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_WORKERD_PARITY_CI==="yes"&&process.env.PGHOST==="127.0.0.1"&&process.env.PGDATABASE==="lcm_local_ci","ci-scope");
 const assets=await verifyReference(options);
 const v=await import("../../../tests/integration/access-vectors.mjs"),j=await import("../../../tests/integration/jwt-vectors.mjs");
 const ak=await v.key("RS256","parity-access"),sk=await j.key("ES256","parity-auth"),now=Math.floor(Date.now()/1000);
 const good=await v.sign(ak,v.claims({iat:now-1,exp:now+240})),wrong=await v.sign(ak,v.claims({aud:["b".repeat(64)],iat:now-1,exp:now+240}));
 const generated=path.join(root,"tests/integration/.private-browser-generated.mjs");
 const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"};
 const roles=["lcm_queue_login","lcm_receipt_login","lcm_assessment_login","lcm_browser_link_login","lcm_browser_grant_login","lcm_browser_identity_login"];
 for(let i=0;i<roles.length;i++)env["CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_"+plan.fixture.bindings[i]]="postgres://"+roles[i]+":synthetic-parity-only@127.0.0.1:5432/lcm_local_increment";
 let child,ended=false,written=false;
 const request=(route,token,method="GET")=>fetch(origin+route,{method,headers:{...(token?{"Cf-Access-Jwt-Assertion":token}:{}),...(method==="POST"?{"Content-Type":"application/json",Origin:origin}:{})},...(method==="POST"?{body:JSON.stringify({action:"list",page:"received"})}:{}),redirect:"error",signal:AbortSignal.timeout(5000)});
 try{
  // Do not touch DB: only asset and pre-admission denials. Full DB/browser chain runs separately.
  fs.writeFileSync(generated,"export default "+JSON.stringify({accessKey:ak.jwk,authKey:sk.jwk,head:"a".repeat(40),authorityId:j.id(7),revision:"7".repeat(40),assets})+";\n",{flag:"wx",mode:0o600});written=true;
  child=spawn("npx",["--yes","wrangler@"+plan.fixture.wrangler,"dev","--local","--ip","127.0.0.1","--port","18771","--inspector-port","18871","--config",plan.fixture.config],{cwd:root,env,detached:true,stdio:"ignore"});
  child.on("error",()=>{ended=true;});child.on("exit",()=>{ended=true;});
  let ready=false;
  for(let i=0;i<90&&!ended;i++){try{if((await request("/",good)).status===200){ready=true;break;}}catch{}await delay(1000);}
  check(ready,"local-worker");
  const hashes={},statuses={};
  for(const route of Object.keys(assets)){
   const anonymous=await request(route),invalid=await request(route,wrong),response=await request(route,good);
   check(anonymous.status===403&&invalid.status===403&&response.status===200,"asset-status");
   check(response.headers.get("cache-control")==="no-store, private"&&response.headers.get("x-content-type-options")==="nosniff"&&response.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"),"asset-headers");
   const digest=sha(Buffer.from(await response.arrayBuffer()));check(digest===plan.reference.assets[route],"response-byte-parity");hashes[route]=digest;statuses[route]=[403,403,200];
  }
  for(const route of ["/data_news.json","/docs/03g8d-integrated-inventory.json","/tools/admin-center/private-readonly/index.html","/index.html"])check((await request(route,good)).status===404,"path-exclusion");
  check((await request("/console",good)).status===405,"api-method");
  check((await request("/console",null,"POST")).status===403,"api-admission");
  return {stage:plan.stage,wrangler:plan.fixture.wrangler,compatibilityDate:plan.fixture.compatibilityDate,assets:hashes,statuses,assetByteParity:true,negativePaths:4,apiMethod:405,anonymousApi:403,signedAccess:true,workerdBundleHash:null,hostedVerified:false,deployment:"blocked"};
 }finally{
  if(child?.pid&&!ended){try{process.kill(-child.pid,"SIGTERM");}catch{}for(let i=0;i<30&&!ended;i++)await delay(100);try{process.kill(-child.pid,"SIGKILL");}catch{}}
  if(written)fs.unlinkSync(generated);
 }
}
module.exports={validateConfig,verifyReference,run};
if(require.main===module)run({mode:"local-test",configuredMarker:plan.stage}).then(r=>console.log("WORKERD_PARITY_EVIDENCE "+JSON.stringify(r)),e=>{console.error(e.message);process.exitCode=1;});
