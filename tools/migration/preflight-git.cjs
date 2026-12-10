"use strict";
// Local read-only preparation, no network, no checkout modification.
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const plan=require("./approved-publications.json"),{candidate}=require("./prepare-approved.cjs"),{audit,FILES}=require("./audit-institutional.cjs");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function prepare({read,exists,revision}){
 if(revision!==plan.sourceCommit)throw Error("SOURCE_REVISION_MISMATCH");
 const manifest=read("scripts/public-assets.json");if(blob(manifest)!=="658c55a07aac0876aecb549aa5acf158366324d2")throw Error("ASSET_MANIFEST_MISMATCH");
 const paths=JSON.parse(manifest),png=paths.filter(x=>/^[a-z0-9_-]+\.png$/.test(x));
 if(png.some(x=>!exists(x)))throw Error("MISSING_IMAGE_BLOB");
 const assets={members:png,ic:png,domains:png,news:png};
 const result=audit({read,assets});if(!result.valid)throw Error("PREFLIGHT_FAILED");
 const originals=Object.fromEntries(Object.entries(FILES).map(([k,v])=>[k,JSON.parse(read(v))]));
 const groups=[originals.researchers,originals.coordinators,originals.emeriti,originals.ic.coords,originals.ic.students,originals.domains_info,originals.news];
 for(const row of groups.flat()){const value=row.photo??row.image;if(!/^https?:/i.test(value)){const name=value.trim().replace(/^(?:\.\/|img\/researchers\/)/,"").replace(/\?v=\d+$/,"");if(!png.includes(name))throw Error("UNLISTED_IMAGE");}}
 const migrated=candidate(read(FILES.publications));
 const renderer=read("js/modules/view_publications.js");if(blob(renderer)!=="47feeafaad0ca682bd4c94569a8f2d8060e6e7b0")throw Error("RENDERER_BASE_MISMATCH");
 return {kind:"lcm-institutional-migration-preflight-v1",sourceCommit:revision,checks:result.checks,domainCounts:migrated.domainCounts,recordCount:migrated.recordCount,manifestEntries:paths.length,imageBlobs:png.length,requiresHumanReview:true,writeEnabled:false};
}
module.exports={prepare};
if(require.main===module){
 if(process.argv.length!==3)throw Error("Usage: node tools/migration/preflight-git.cjs /private/institutional-clone");
 const cwd=path.resolve(process.argv[2]),git=args=>execFileSync("git",args,{cwd,encoding:"buffer",maxBuffer:2*1024*1024,stdio:["ignore","pipe","pipe"]});
 const revision=git(["rev-parse","--verify",plan.sourceCommit+"^{commit}"]).toString("ascii").trim();
 const read=file=>git(["cat-file","blob",revision+":"+file]),exists=file=>{try{return git(["cat-file","-t",revision+":"+file]).toString().trim()==="blob";}catch{return false;}};
 process.stdout.write(JSON.stringify(prepare({read,exists,revision}),null,2)+"\n");
}
