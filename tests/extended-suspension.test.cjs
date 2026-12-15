"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{resolve}=require("node:path"),{createHash}=require("node:crypto");
const old=require("../tools/content-review/integrated-suspension/plan.cjs"),next=require("../tools/content-review/integrated-suspension/extended.cjs");
test("03G.7G.1 historical suspension preserved, registry first and exact eight components",()=>{
 assert.deepEqual(next.order,["authority-registry",...old.order]);
 assert(Object.isFrozen(next.order));assert.equal(new Set(next.order).size,8);
 const [registry,...rest]=next.pieces();assert.equal(rest.join("\n"),old.suspensionBody());
 const bytes=readFileSync(resolve(__dirname,"../tools/content-review/authority-registry/suspend.sql"));
 assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),"8a087fe8ffdb8f0f7295b5f71b84b850b125287e");
 assert.equal(registry,bytes.toString("utf8"));assert.equal(next.suspensionBody(),registry+"\n"+old.suspensionBody());
 assert.match(registry,/current_database\(\)<>'lcm_local_increment'/);
 assert.match(registry,/pg_try_advisory_xact_lock\(306,614\)/);
 assert.doesNotMatch(registry,/\b(?:drop|truncate|delete|grant)\b/i);
});
