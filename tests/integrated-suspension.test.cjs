"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const {order,suspensionBody}=require("../tools/content-review/integrated-suspension/plan.cjs");
const audit=require("../docs/03g6p-audit-baseline.json");
test("03G.6V exact reverse order and unchanged source suspension bodies",()=>{
 assert.deepEqual(order,[...audit.installationOrder,"distributed-checkpoint"].reverse());
 const expected=order.map(name=>readFileSync(join(__dirname,"../tools/content-review",name,"suspend.sql"),"utf8")).join("\n");
 assert.equal(suspensionBody(),expected);
 assert.equal((expected.match(/pg_try_advisory_xact_lock\(306,\s*614\)/g)||[]).length,7);
 assert.doesNotMatch(expected,/\b(?:delete\s+from|truncate\s+table|drop\s+(?:table|schema))\b/i);
});
