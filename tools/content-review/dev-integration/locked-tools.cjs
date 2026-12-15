"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8n-locked-tools.json"),{verifyPinned}=require("./tool-lock-verify.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),sha=b=>createHash("sha256").update(b).digest("hex");
const check=(v,w)=>{if(!v)throw Error("LOCKED_TOOLS_BLOCKED:"+w);};
function verifyPlan({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&p.decision==="NO_GO"&&p.deployment==="blocked"&&!p.hostedVerified&&p.result===null,"scope");
 verifyPinned({mode:"local-test",configuredMarker:"03g8k1-local-only"});
 for(const [f,h] of Object.entries(p.pins)){const a=path.join(root,f);check(fs.lstatSync(a).isFile()&&fs.realpathSync(a)===a,"path");const b=fs.readFileSync(a);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin");}
 return {stage:p.stage,pins:Object.keys(p.pins).length,entries:p.entries,deployment:"blocked"};
}
function verifyInstalled(directory){
 check(fs.realpathSync(directory)===directory,"directory");
 const raw=fs.readFileSync(path.join(directory,"package-lock.json"));check(sha(raw)===p.lockSha256,"lock");
 const lock=JSON.parse(raw),actual=new Set();
 function scan(nm){
  if(!fs.existsSync(nm))return;
  check(fs.realpathSync(nm)===nm,"node-modules");
  const entries=fs.readdirSync(nm).filter(x=>!x.startsWith("."));
  for(const n of entries.flatMap(x=>x.startsWith("@")?fs.readdirSync(path.join(nm,x)).map(y=>x+"/"+y):[x])){
   const dir=path.join(nm,n),k=path.relative(directory,dir).split(path.sep).join("/");
   check(fs.lstatSync(dir).isDirectory()&&fs.realpathSync(dir)===dir&&Object.hasOwn(lock.packages,k),"extra:"+k);
   const f=path.join(dir,"package.json");check(fs.realpathSync(f)===f&&fs.lstatSync(f).isFile(),"manifest");
   const pkg=JSON.parse(fs.readFileSync(f));check(pkg.name===n&&pkg.version===lock.packages[k].version,"version:"+k);actual.add(k);scan(path.join(dir,"node_modules"));
  }
 }
 scan(path.join(directory,"node_modules"));
 const omitted=Object.entries(lock.packages).filter(([k])=>k&&!actual.has(k));check(omitted.every(([,v])=>v.optional===true),"required-missing");
 for(const [n,v] of Object.entries(p.versions))check(actual.has("node_modules/"+n)&&lock.packages["node_modules/"+n].version===v,"direct");
 return {installed:actual.size,omittedOptional:omitted.length,lockEntries:p.entries,lockSha256:sha(raw)};
}
function marker(file,name){const lines=fs.readFileSync(file,"utf8").split("\n").filter(x=>x.startsWith(name+" "));check(lines.length===1,"marker:"+name);return JSON.parse(lines[0].slice(name.length+1));}
function run(){
 verifyPlan({mode:"local-test",configuredMarker:p.stage});
 check(process.env.GITHUB_REPOSITORY==="guigrigoli-design/lcm-content-sandbox"&&process.env.GITHUB_REPOSITORY_ID==="1489289295"&&process.env.LCM_LOCKED_TOOLS_CI==="yes"&&process.env.PGHOST==="127.0.0.1"&&process.env.PGDATABASE==="lcm_local_ci","ci");
 const temp=fs.realpathSync(process.env.RUNNER_TEMP),dir=path.join(temp,"lcm-bundler"),installed=verifyInstalled(dir);
 if(process.argv[2]==="preflight"){console.log("LOCKED_TOOLS_PREFLIGHT "+JSON.stringify(installed));return;}
 const bundle=marker(path.join(temp,"lcm-locked-bundle.txt"),"PRIVATE_BUNDLE_EVIDENCE"),parity=marker(path.join(temp,"lcm-locked-parity.txt"),"WORKERD_PARITY_EVIDENCE");
 const pg=fs.readFileSync(path.join(temp,"private-browser-results.txt"),"utf8");
 check(bundle.bundleSha256===p.bundleReference&&bundle.reproducibleWithinRun&&bundle.hostedVerified===false,"bundle");
 check(parity.assetByteParity&&parity.wrangler===p.versions.wrangler&&parity.hostedVerified===false,"parity");
 check(pg.includes("PRIVATE_BROWSER_WORKER_PG_OK:")&&pg.includes("EIGHT_COMPONENT_SUSPENSION_OK:")&&/^# tests 123$/m.test(pg)&&/^# pass 123$/m.test(pg)&&/^# fail 0$/m.test(pg),"integration");
 const calls=fs.readFileSync(path.join(temp,"lcm-locked-invocations.jsonl"),"utf8").trim().split("\n").map(JSON.parse);
 check(["18768","18769","18770","18771"].every(port=>calls.some(x=>x.port===port&&x.version===p.versions.wrangler))&&calls.filter(x=>x.port==="18771").length>=2,"invocations");
 console.log("LOCKED_TOOLS_EVIDENCE "+JSON.stringify({stage:p.stage,...installed,versions:p.versions,bundleSha256:bundle.bundleSha256,assetByteParity:true,integratedTests:123,localWranglerInvocations:calls.length,allFourFixtures:true,hostedVerified:false,deployment:"blocked"}));
}
module.exports={verifyPlan,verifyInstalled};
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
