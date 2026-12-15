"use strict";
// Local packaging only. No filesystem writes, remote destinations or deployment.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const manifest=require("../../../docs/03g7f5-private-distribution.json");
const root=path.resolve(__dirname,"../../..");
const expected=Object.freeze({"/":"tools/admin-center/private-readonly/index.html","/start.mjs":"tools/admin-center/private-readonly/start.mjs","/review.css":"tools/admin-center/reviewer/review.css"});
const check=x=>{if(!x)throw Error("PRIVATE_PACKAGE_BLOCKED");};
function createPrivatePackage({mode,configuredMarker,plan=manifest}){
 check(mode==="local-test"&&configuredMarker==="03g7f5-local-only"&&plan?.mode===mode&&plan.stage===configuredMarker&&
  plan.origin==="http://127.0.0.1:18771"&&plan.deployment==="blocked"&&plan.invitesEnabled===false&&plan.mutationsEnabled===false&&
  plan.target?.worker==="lcm-eceme-dev"&&plan.target.projectRef==="myfgimscxvczmkhxunij"&&plan.target.status==="unconfigured");
 check(Array.isArray(plan.assets)&&plan.assets.length===3&&new Set(plan.assets.map(x=>x.route)).size===3);
 function read(p,hash){
  const file=path.join(root,p);
  check(fs.lstatSync(file).isFile()&&fs.realpathSync(file)===path.join(fs.realpathSync(root),p));
  const bytes=fs.readFileSync(file);
  check(bytes.length>0&&bytes.length<=300000&&createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")===hash);
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
 }
 check(plan.entrypoint?.path==="tools/content-review/dev-integration/persistent-private-boundary.mjs");
 read(plan.entrypoint.path,plan.entrypoint.gitBlob);
 const assets=new Map();
 for(const x of plan.assets){
  check(Object.hasOwn(expected,x.route)&&x.path===expected[x.route]&&typeof x.gitBlob==="string"&&/^[a-f0-9]{40}$/.test(x.gitBlob));
  assets.set(x.route,read(x.path,x.gitBlob));
 }
 return Object.freeze({async loadAsset(route){return assets.get(route);}});
}
module.exports={createPrivatePackage};
