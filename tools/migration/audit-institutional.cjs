"use strict";
// Read-only local preflight. Never copy institutional data into sandbox.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const {validate}=require("../../js/content-safety.js"),{candidate}=require("./prepare-approved.cjs");
const {createCenter}=require("../admin-center/model.cjs");
const FILES=Object.freeze({intro:"data_intro.json",news:"data_news.json",events:"data_events.json",domains_info:"data_domains.json",researchers:"data_researchers.json",coordinators:"data_coordinators.json",emeriti:"data_emeriti.json",publications:"data_publications.json",theses:"data_theses.json",ic:"data_ic.json"});
function audit({read,assets,migrate=candidate}){
 const data={},checks={};
 for(const [key,file] of Object.entries(FILES)){
  try{
   const raw=read(file);if(!Buffer.isBuffer(raw)||raw.length>262144)throw Error("INVALID_BYTES");
   const blob=createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
   const original=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
   const value=key==="publications"?migrate(raw).proposedRows:original;
   if(!validate(key,value))throw Error("SCHEMA_INVALID");
   data[key]=value;checks[key]={ok:true,blob,count:Array.isArray(value)?value.length:key==="ic"?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,v.length])):1};
  }catch(e){checks[key]={ok:false,error:["INVALID_BYTES","SCHEMA_INVALID","SOURCE_BLOB_MISMATCH","LEGACY_SCHEMA_INVALID","LEGACY_METADATA_INVALID","TARGET_SCHEMA_INVALID","COUNT_MISMATCH"].includes(e.message)?e.message:"READ_OR_PARSE_FAILED"};}
 }
 let valid=false;if(Object.values(checks).every(c=>c.ok))try{createCenter({data,assets});valid=true;}catch{}
 return {kind:"institutional-preflight-v1",checks,valid,writeEnabled:false,requiresHumanReview:true};
}
module.exports={audit,FILES};
if(require.main===module){
 if(process.argv.length!==4)throw Error("Usage: node tools/migration/audit-institutional.cjs /private/checkout /private/approved-assets.json");
 const root=path.resolve(process.argv[2]),assets=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));
 const report=audit({read:file=>fs.readFileSync(path.join(root,file)),assets});
 process.stdout.write(JSON.stringify(report,null,2)+"\n");if(!report.valid)process.exitCode=1;
}
