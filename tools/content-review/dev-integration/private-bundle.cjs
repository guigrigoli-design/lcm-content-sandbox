"use strict";
// Node 22 rehearsal only. No server, output files, Worker entrypoint or deployment.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{builtinModules}=require("node:module");
const manifest=require("../../../docs/03g8d-integrated-inventory.json");
const {verifyInventory}=require("./integrated-inventory.cjs");
const {createPrivatePackage}=require("./private-package.cjs");
const root=path.resolve(__dirname,"../../.."),entry="lcm-private-rehearsal-entry.mjs",outfile="lcm-private-rehearsal.cjs",version="0.25.12";
const prefix="tools/runtime-deps/",sha=b=>createHash("sha256").update(b).digest("hex");
const check=(ok,why)=>{if(!ok)throw Error("PRIVATE_BUNDLE_BLOCKED:"+why);};
function scope({mode,configuredMarker}={}){check(mode==="local-test"&&configuredMarker==="03g8e-bundle-only","scope");}
function validateMetafile(meta){
 check(meta&&typeof meta.inputs==="object"&&typeof meta.outputs==="object","metafile");
 const inputs=Object.keys(meta.inputs),internal=new Set(),npm=new Set(),externals=new Set();
 check(inputs.includes(entry),"entry");
 for(const p of inputs){
  if(p===entry)continue;
  check(!p.includes("\\")&&!p.split("/").some(x=>!x||x==="."||x==="..")&&!p.startsWith("/"),"input-path");
  if(Object.hasOwn(manifest.server.modules,p)){internal.add(p);continue;}
  const m=/^tools\/runtime-deps\/(node_modules\/[a-z0-9-]+)\/.+$/.exec(p);
  check(m&&Object.hasOwn(manifest.npm.packages,m[1]),"input-exclusion:"+p);npm.add(m[1]);
 }
 check(internal.size===19&&npm.has("node_modules/pg"),"closure");
 const outputs=Object.keys(meta.outputs);check(outputs.length===1&&outputs[0]===outfile,"output");
 const output=meta.outputs[outfile];check(output.entryPoint===entry&&Number.isSafeInteger(output.bytes)&&output.bytes>0&&output.bytes<=5*1024*1024,"output-entry");
 for(const p of Object.keys(output.inputs||{}))check(inputs.includes(p),"output-input");
 for(const item of [...Object.values(meta.inputs).flatMap(x=>x.imports||[]),...(output.imports||[])]){
  if(item.external){const d=item.path;check(d==="pg-native"||builtinModules.includes(d)||builtinModules.includes(d.replace(/^node:/,"")),"external:"+d);externals.add(d);}
  else if(item.path)check(inputs.includes(item.path),"unresolved:"+item.path);
 }
 return {internal:internal.size,npmBundled:[...npm].sort(),externals:[...externals].sort(),inputs:inputs.length};
}
function inspectInstalled(){
 const directory=path.join(root,prefix,"node_modules");
 check(fs.realpathSync(directory)===directory,"installed-path");
 const names=fs.readdirSync(directory).filter(x=>x!==".package-lock.json"&&x!==".bin").sort();
 const expected=Object.keys(manifest.npm.packages).map(x=>x.slice("node_modules/".length)).sort();
 check(JSON.stringify(names)===JSON.stringify(expected),"installed-names");
 for(const name of names){
  const dir=path.join(directory,name),file=path.join(dir,"package.json");
  check(fs.lstatSync(dir).isDirectory()&&fs.realpathSync(file)===file&&fs.lstatSync(file).isFile(),"installed-file");
  const pkg=JSON.parse(fs.readFileSync(file,"utf8"));
  check(pkg.name===name&&pkg.version===manifest.npm.packages["node_modules/"+name].version,"installed-version:"+name);
 }
 const resolved=require.resolve("pg",{paths:[path.join(root,prefix)]});
 check(resolved===path.join(directory,"pg/lib/index.js"),"pg-resolution");
 return names.length;
}
async function run(options){
 scope(options);
 check(process.env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_PRIVATE_BUNDLE_CI==="yes","ci-scope");
 check(process.platform==="linux"&&process.arch==="x64"&&process.versions.node.startsWith("22."),"runtime");
 verifyInventory({mode:"local-test",configuredMarker:"03g8d-inventory-only"});
 const installed=inspectInstalled();
 const dir=path.join(process.env.RUNNER_TEMP||"","lcm-bundler","node_modules","esbuild");
 check(path.isAbsolute(dir)&&fs.realpathSync(dir)===dir,"tool-path");
 const esbuild=require(dir);check(esbuild.version===version,"tool-version");
 const contents=manifest.server.roots.map((p,i)=>"export * as module"+i+" from "+JSON.stringify("./"+p)+";").join("\n")+"\nexport {default as pg} from './tools/runtime-deps/node_modules/pg/lib/index.js';\n";
 const config={absWorkingDir:root,stdin:{contents,resolveDir:root,sourcefile:entry,loader:"js"},bundle:true,platform:"node",target:"node22",format:"cjs",outfile,write:false,metafile:true,sourcemap:false,legalComments:"inline",external:["pg-native"],logLevel:"silent"};
 const build=async()=>{
  const result=await esbuild.build(config);
  check(result.warnings.length===0&&result.outputFiles.length===1,"build-result");
  const stats=validateMetafile(result.metafile),bytes=Buffer.from(result.outputFiles[0].contents);
  check(bytes.length===result.metafile.outputs[outfile].bytes,"bytes");
  for(const p of Object.keys(result.metafile.inputs)){
   if(p===entry)continue;
   const file=path.join(root,p);check(fs.lstatSync(file).isFile()&&fs.realpathSync(file)===file,"resolved-file:"+p);
  }
  return {stats,bytes};
 };
 const first=await build(),second=await build();
 check(first.bytes.equals(second.bytes)&&JSON.stringify(first.stats)===JSON.stringify(second.stats),"reproducibility");
 // Execute the bundle in-memory on Node, under the network-denying test preload.
 const Module=require("node:module"),mod=new Module(path.join(root,outfile),module);
 mod.filename=path.join(root,outfile);mod.paths=[];
 mod.require=id=>{check(id!=="pg-native"&&(builtinModules.includes(id)||builtinModules.includes(id.replace(/^node:/,""))),"runtime-external:"+id);return require(id);};
 mod._compile(first.bytes.toString("utf8"),mod.filename);
 const api=mod.exports;
 check(typeof api.pg.Client==="function"&&typeof api.module0.createPersistentPrivateBoundary==="function"&&Object.keys(api).length===9,"exports");
 const pack=createPrivatePackage({mode:"local-test",configuredMarker:"03g7f5-local-only"});
 const assets={};for(const route of ["/","/start.mjs","/review.css"]){const content=await pack.loadAsset(route);check(typeof content==="string"&&content.length>0,"asset");assets[route]=sha(Buffer.from(content));}
 const origin="http://127.0.0.1:18771";
 const handler=api.module0.createPersistentPrivateBoundary({mode:"local-test",configuredOrigin:origin,configuredMarker:"03g7f5-local-only",policyRevision:"7".repeat(40),authorityId:"00000000-0000-4000-8000-000000000707",queryLinks:async()=>({rows:[]}),queryGrants:async()=>({rows:[]}),access:{verifyToken:async t=>{if(t!=="synthetic-bundle-only")throw Error("denied");return {accessSubject:"synthetic",expiresAt:4102444800};}},identity:{resolve:async()=>{throw Error("denied");}},readHead:async()=>"a".repeat(40),createAdapters:async()=>{throw Error("not reached");},loadAsset:pack.loadAsset});
 const req=(route,token,method="GET")=>new Request(origin+route,{method,headers:{Host:new URL(origin).host,...(token?{"cf-access-jwt-assertion":token}:{})}});
 for(const route of Object.keys(assets)){
  check((await handler(req(route))).status===403,"anonymous");
  const response=await handler(req(route,"synthetic-bundle-only"));check(response.status===200&&sha(Buffer.from(await response.text()))===assets[route],"authorized-asset");
 }
 check((await handler(req("/data_news.json","synthetic-bundle-only"))).status===404,"public-fallback");
 check((await handler(req("/console","synthetic-bundle-only"))).status===405,"api-method");
 check((await handler(req("/console",null,"POST"))).status===403,"anonymous-api");
 return {stage:"03g8e-bundle-only",deployment:"blocked",runtime:"node22-linux-x64",bundler:version,installed, ...first.stats,bytes:first.bytes.length,bundleSha256:sha(first.bytes),privateAssetsSha256:assets,reproducibleWithinRun:true,syntheticBoundarySmoke:true,hostedVerified:false};
}
module.exports={scope,validateMetafile,inspectInstalled,run};
if(require.main===module)run({mode:"local-test",configuredMarker:"03g8e-bundle-only"}).then(r=>process.stdout.write("PRIVATE_BUNDLE_EVIDENCE "+JSON.stringify(r)+"\n"),e=>{console.error(e.message);process.exitCode=1;});
