"use strict";
// Composition only. This is not a migration, connection manager or deployment tool.
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const order=Object.freeze(["distributed-checkpoint","mandate-supervision","mandate-continuity","shared-queue","review-recovery","review-mandate","preview-increment"]);
function suspensionBody(){
 return order.map(name=>readFileSync(join(__dirname,"..",name,"suspend.sql"),"utf8")).join("\n");
}
module.exports={order,suspensionBody};
