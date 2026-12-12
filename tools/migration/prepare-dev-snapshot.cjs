"use strict";
// Private CLI: verify the already-prepared publication artifact and canonical Git blobs.
// Writes a new private temporary snapshot only; no checkout, remote calls, database or deployment.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process");
const P=require("../content-review/institutional-read-plan.json"),{seal}=require("../content-review/dev-prepared-snapshot.cjs"),{FILES}=require("./audit-institutional.cjs"),{candidate}=require("./prepare-approved.cjs"),{gitBlob,run:verifyLocal}=require("./verify-local.cjs");
function checked(raw,sha){assert(Buffer.isBuffer(raw)&&raw.length<=262144&&gitBlob(raw)===sha,"PINNED_BLOB_MISMATCH");return raw;}
function assemble({read,preparedPublications,migrate=candidate,plan=P}){
 const raw={};for(const [p,sha] of Object.entries(plan.files))raw[p]=checked(read(p),sha);
 const result=migrate(raw[FILES.publications]);
 const expected=Buffer.from(JSON.stringify(result.proposedRows,null,2)+"\n");
 assert(Buffer.isBuffer(preparedPublications)&&expected.equals(preparedPublications),"PREPARED_PUBLICATIONS_MISMATCH");
 const data=Object.fromEntries(Object.entries(FILES).map(([k,p])=>[k,JSON.parse(k==="publications"?preparedPublications:raw[p])]));
 const list=JSON.parse(raw["scripts/public-assets.json"]);
 assert(Array.isArray(list)&&new Set(list).size===list.length,"INVALID_ASSET_MANIFEST");
 const png=list.filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x));
 const assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
 return seal({data,assets});
}
function run(root,migrationDir){
 const cwd=path.resolve(root),git=args=>execFileSync("git",args,{cwd,encoding:"buffer",maxBuffer:64*1024*1024,stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"}});
 const head=()=>git(["rev-parse","--verify","refs/heads/main"]).toString("ascii").trim();
 assert.equal(head(),P.revision,"LOCAL_MAIN_CHANGED");
 const report=verifyLocal(cwd);assert.equal(report.verifiedPngBlobs,56);assert.equal(report.metadataPreservedRecords,65);
 const read=p=>git(["cat-file","blob",P.revision+":"+p]);
 const snapshot=assemble({read,preparedPublications:fs.readFileSync(path.join(path.resolve(migrationDir),"candidate/data_publications.json"))});
 assert.equal(head(),P.revision,"LOCAL_MAIN_CHANGED");
 const center=require("../admin-center/model.cjs").createCenter(snapshot),inv=center.inventory();
 assert.equal(inv.counts.publications,65);assert.deepEqual(inv.domains.map(d=>[d.id,d.publications]).sort((a,b)=>a[0]-b[0]),[[1,24],[2,19],[3,22]]);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-dev-prepared-snapshot-"));
 try{
  fs.writeFileSync(path.join(dir,"snapshot.json"),JSON.stringify(snapshot)+"\n",{flag:"wx",mode:0o600});
  return {status:"DEV_SNAPSHOT_PREPARED_NOT_DEPLOYABLE",baseRevision:snapshot.baseRevision,snapshotDigest:snapshot.snapshotDigest,publications:65,domains:{1:24,2:19,3:22},pngVerified:56,privateDirectory:dir,requiresHumanReview:true,writeEnabled:false,deployEnabled:false};
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
module.exports={assemble,run};
if(require.main===module){try{assert.equal(process.argv.length,4,"USAGE");console.log(JSON.stringify(run(process.argv[2],process.argv[3]),null,2));}catch(e){console.error("DEV_SNAPSHOT_PREPARATION_UNCONFIRMED:",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}}
