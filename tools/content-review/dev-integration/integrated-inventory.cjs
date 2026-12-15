"use strict";
// Offline inventory verification, not a bundler or hosted entrypoint.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const manifest=require("../../../docs/03g8d-integrated-inventory.json");
const publicPins=require("../../../docs/03g8b-public-asset-pins.json");
const privatePlan=require("../../../docs/03g7f5-private-distribution.json");
const publicPlan=require("../../../docs/03g8a-public-reconciliation.json");
const readiness=require("../../../docs/03g7h-deployment-readiness.json");
const root=path.resolve(__dirname,"../../..");
const check=(ok,why)=>{if(!ok)throw Error("INTEGRATED_INVENTORY_BLOCKED:"+why);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function verifyInventory({mode,configuredMarker,plan=manifest}={}){
 check(mode==="local-test"&&configuredMarker==="03g8d-inventory-only"&&plan.stage===configuredMarker&&plan.scope===mode&&plan.deployment==="blocked"&&plan.hostedEntrypoint===null,"scope");
 check(same(plan,manifest),"manifest-drift");
 const base=fs.realpathSync(root);
 function read(p,h){
  check(typeof p==="string"&&/^[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split("/").some(x=>!x||x==="."||x==="..")&&/^[a-f0-9]{40}$/.test(h),"path-or-pin");
  const file=path.join(base,p);check(fs.lstatSync(file).isFile()&&fs.realpathSync(file)===file,"regular-file:"+p);
  const b=fs.readFileSync(file);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"blob:"+p);
  return new TextDecoder("utf-8",{fatal:true}).decode(b);
 }
 const modules=plan.server.modules,seen=new Set(),builtins=new Set(),pending=[...plan.server.roots];
 check(pending.length===8&&Object.keys(modules).length===19,"server-count");
 while(pending.length){
  const p=pending.pop();if(seen.has(p))continue;seen.add(p);
  check(Object.hasOwn(modules,p)&&/^(?:tools\/content-review\/.+\.(?:cjs|mjs)|js\/content-safety\.js)$/.test(p),"module:"+p);
  const code=read(p,modules[p]);
  const imports=[...new Set([...code.matchAll(/(?:\brequire\s*\(\s*|\bfrom\s+|\bimport\s*(?:\(\s*)?)(["'])([^"'\r\n]+)\1/g)].map(x=>x[2]))];
  for(const match of code.matchAll(/\b(?:require|import)\s*\(\s*([^"' \t\r\n])/g))check(false,"nonliteral:"+p);
  for(const d of imports){
   if(d.startsWith(".")){const target=path.posix.normalize(path.posix.join(path.posix.dirname(p),d));check(Object.hasOwn(modules,target),"unclosed:"+target);pending.push(target);}
   else{check(d==="node:crypto","external:"+d);builtins.add(d);}
  }
 }
 check(seen.size===Object.keys(modules).length&&same([...builtins].sort(),plan.server.builtins),"unreachable");
 check(plan.public.paths===79&&Object.keys(publicPins.blobs).length===79&&publicPins.sourceCommit===plan.public.commit&&same([...plan.public.changes].sort(),[...publicPlan.changes].sort())&&plan.public.candidateDistributionHash===null,"public");
 check(plan.public.sharedValidator===modules["js/content-safety.js"]&&plan.public.sharedValidator===publicPlan.validator.sandbox,"shared-validator");
 check(Object.keys(plan.privateAssets).length===3&&privatePlan.deployment==="blocked"&&!privatePlan.invitesEnabled&&!privatePlan.mutationsEnabled,"private");
 for(const a of privatePlan.assets){
  const e=plan.privateAssets[a.route];check(e?.path===a.path&&e.gitBlob===a.gitBlob&&!Object.hasOwn(publicPins.blobs,e.path)&&!Object.hasOwn(publicPins.blobs,a.route.slice(1)),"private-separation");read(e.path,e.gitBlob);
 }
 const candidates=[...seen,...Object.values(plan.privateAssets).map(x=>x.path),...Object.keys(plan.npm.references)];
 for(const p of candidates)check(!plan.excludedPrefixes.some(x=>p.startsWith(x))&&!p.endsWith(".sql")&&!Object.hasOwn(plan.evidenceOnly,p),"exclusion");
 for(const [p,h] of Object.entries(plan.evidenceOnly))read(p,h);
 const pkg=JSON.parse(read("tools/runtime-deps/package.json",plan.npm.references["tools/runtime-deps/package.json"]));
 const lock=JSON.parse(read("tools/runtime-deps/package-lock.json",plan.npm.references["tools/runtime-deps/package-lock.json"]));
 check(same(pkg.dependencies,{pg:"8.16.3"})&&lock.lockfileVersion===3&&same(lock.packages[""].dependencies,pkg.dependencies),"npm-root");
 const packages=Object.fromEntries(Object.entries(lock.packages).filter(([k])=>k).map(([k,v])=>[k,{version:v.version,integrity:v.integrity,resolved:v.resolved}]));
 check(same(packages,plan.npm.packages)&&Object.keys(packages).length===14&&!plan.npm.installedTreeVerified,"npm-pins");
 for(const [k,v] of Object.entries(lock.packages)){
  if(k)check(/^node_modules\/[a-z0-9-]+$/.test(k)&&/^sha512-[A-Za-z0-9+/=]+$/.test(v.integrity)&&v.resolved.startsWith("https://registry.npmjs.org/"),"npm-entry");
  for(const d of Object.keys({...v.dependencies,...v.optionalDependencies,...v.peerDependencies}))
   check(Object.hasOwn(packages,"node_modules/"+d)||(d==="pg-native"&&v.peerDependenciesMeta?.[d]?.optional===true),"npm-unclosed:"+d);
 }
 check(readiness.currentDecision==="NO_GO"&&readiness.target.hostedChangesAuthorized===false&&readiness.prerequisites.length===12&&plan.gates.bundlerClosure==="pending","readiness");
 return Object.freeze({stage:plan.stage,publicAssets:79,privateAssets:3,serverModules:seen.size,npmPackages:Object.keys(packages).length,hostedEntrypoint:null,deployment:"blocked",literalImportClosure:true,bundlerVerified:false});
}
module.exports={verifyInventory};
if(require.main===module)process.stdout.write(JSON.stringify(verifyInventory({mode:"local-test",configuredMarker:"03g8d-inventory-only"}),null,2)+"\n");
