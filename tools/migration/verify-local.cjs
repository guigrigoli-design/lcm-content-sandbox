"use strict";
// Read-only local institutional verification. No network, credentials or data output.
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const {createHash}=require("node:crypto");
const assert=require("node:assert/strict");
const {prepare}=require("./preflight-git.cjs");
const {candidate}=require("./prepare-approved.cjs");
const plan=require("./approved-publications.json");
const SIGNATURE=Buffer.from("89504e470d0a1a0a","hex");
const table=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^table[(c^b)&255];return (c^0xffffffff)>>>0;}
function verifyPng(bytes){
 assert(Buffer.isBuffer(bytes)&&bytes.length>=45&&bytes.subarray(0,8).equals(SIGNATURE),"PNG_SIGNATURE");
 let pos=8, count=0, hasData=false, ended=false;
 while(pos<bytes.length){
  assert(pos+12<=bytes.length,"PNG_TRUNCATED");
  const len=bytes.readUInt32BE(pos),end=pos+12+len;
  assert(end<=bytes.length,"PNG_TRUNCATED");
  const type=bytes.toString("ascii",pos+4,pos+8);
  assert(/^[A-Za-z]{4}$/.test(type),"PNG_CHUNK_TYPE");
  assert.equal(crc32(bytes.subarray(pos+4,end-4)),bytes.readUInt32BE(end-4),"PNG_CRC");
  if(count===0){assert(type==="IHDR"&&len===13,"PNG_IHDR");assert(bytes.readUInt32BE(pos+8)>0&&bytes.readUInt32BE(pos+12)>0,"PNG_DIMENSIONS");}
  else assert(type!=="IHDR","PNG_DUPLICATE_IHDR");
  if(type==="IDAT")hasData=true;
  count++;pos=end;
  if(type==="IEND"){assert(len===0&&pos===bytes.length,"PNG_IEND");ended=true;break;}
 }
 assert(hasData&&ended,"PNG_INCOMPLETE");
}
function gitBlob(bytes){return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");}
function verifyPublications(raw,result){
 const rows=JSON.parse(raw.toString("utf8"));
 assert.equal(rows.length,result.proposedRows.length);
 assert.equal(plan.assignments.length,rows.length);
 for(let i=0;i<rows.length;i++){
  const {subarea_id,...before}=rows[i],{domain_id,...after}=result.proposedRows[i];
  assert(!Object.hasOwn(result.proposedRows[i],"subarea_id"),"LEGACY_FIELD");
  assert.equal(domain_id,plan.assignments.find(a=>a.index===i).domain_id);
  assert.deepEqual(before,after,"METADATA_CHANGED");
 }
 return rows.length;
}
function run(root){
 const cwd=path.resolve(root);
 const git=args=>execFileSync("git",args,{cwd,encoding:"buffer",maxBuffer:64*1024*1024,stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_TERMINAL_PROMPT:"0"}});
 const revision=git(["rev-parse","--verify",plan.sourceCommit+"^{commit}"]).toString("ascii").trim();
 const read=file=>git(["cat-file","blob",revision+":"+file]);
 const exists=file=>{try{return git(["cat-file","-t",revision+":"+file]).toString().trim()==="blob";}catch{return false;}};
 const report=prepare({read,exists,revision});
 const manifest=JSON.parse(read("scripts/public-assets.json")),png=manifest.filter(x=>/^[a-z0-9_-]+\.png$/.test(x));
 assert.equal(png.length,56,"PNG_COUNT");assert.equal(new Set(png).size,png.length,"PNG_DUPLICATE");
 for(const file of png){
  const entry=git(["ls-tree",revision,"--",file]).toString("ascii").trim();
  const match=/^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(entry);
  assert(match&&match[2]===file,"PNG_TREE_ENTRY");
  const bytes=read(file);assert.equal(gitBlob(bytes),match[1],"PNG_GIT_HASH");verifyPng(bytes);
 }
 const raw=read("data_publications.json"),migrated=candidate(raw);
 return {...report,verifiedPngBlobs:png.length,pngValidation:"git-sha1+signature+chunk-crc+IHDR/IDAT/IEND",metadataPreservedRecords:verifyPublications(raw,migrated)};
}
module.exports={verifyPng,gitBlob,verifyPublications,run};
if(require.main===module){
 try{assert.equal(process.argv.length,3,"USAGE");console.log(JSON.stringify(run(process.argv[2]),null,2));}
 catch(e){console.error("Institutional preflight failed; inspect locally:",e.code??e.name);process.exitCode=1;}
}
