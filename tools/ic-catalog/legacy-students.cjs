"use strict";
// Supersedes former student-domain migration policy; no automatic assignment.
const safety=require("../../js/content-safety.js");
function verifyUnclassified(data){
 if(!safety.validate("ic",data))throw Error("IC_SCHEMA_INVALID");
 return {kind:"lcm-ic-unclassified-review-v2",studentCount:data.students.length,requiresMigration:false,domainAssigned:false};
}
module.exports={verifyUnclassified};
