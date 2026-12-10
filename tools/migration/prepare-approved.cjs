"use strict";
const {createHash}=require("node:crypto");
const {prepareClassification,migratePublications}=require("../research-structure/legacy-publications.cjs");
const plan=require("./approved-publications.json");
function candidate(raw){
 if(!Buffer.isBuffer(raw))throw Error("RAW_BYTES_REQUIRED");
 const sha=createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
 if(sha!==plan.sourceBlob)throw Error("SOURCE_BLOB_MISMATCH");
 const rows=JSON.parse(raw.toString("utf8"));
 const prep=prepareClassification(rows);
 const result=migratePublications(rows,{sourceDigest:prep.sourceDigest,assignments:plan.assignments});
 if(result.recordCount!==65||JSON.stringify(result.domainCounts)!==JSON.stringify({1:24,2:19,3:22}))throw Error("COUNT_MISMATCH");
 return result;
}
module.exports={candidate};
if(require.main===module){
 const fs=require("node:fs");
 if(process.argv.length!==3)throw Error("Usage: node tools/migration/prepare-approved.cjs /private/path/data_publications.json");
 process.stdout.write(JSON.stringify(candidate(fs.readFileSync(process.argv[2])),null,2)+"\n");
}
