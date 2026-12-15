"use strict";
// Extend, never replace, the historical seven-component suspension plan.
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const historical=require("./plan.cjs");
const order=Object.freeze(["authority-registry",...historical.order]);
function pieces(){
 return order.map(name=>readFileSync(join(__dirname,"..",name,"suspend.sql"),"utf8"));
}
function suspensionBody(){return pieces().join("\n");}
module.exports={order,pieces,suspensionBody};
