"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {validateConfig,verifyReference}=require("../tools/content-review/dev-integration/workerd-parity.cjs");
const config=require("./integration/wrangler-private-browser.json");
const options={mode:"local-test",configuredMarker:"03g8f-local-only"};
test("03G.8F pinned local fixture covers all eight server roots and exact Node asset hashes",async()=>{
 assert.deepEqual(Object.keys(await verifyReference(options)),["/","/start.mjs","/review.css"]);
});
test("03G.8F rejects hosted settings, changed bindings and unexpected config keys",()=>{
 for(const patch of [{workers_dev:true},{preview_urls:true},{routes:["*"]},{hyperdrive:config.hyperdrive.map((b,i)=>i?b:{...b,id:"a".repeat(32)})},{compatibility_flags:[]},{main:"worker.mjs"},{vars:{LCM_REHEARSAL:"production"}}])
 assert.throws(()=>validateConfig({...config,...patch}),/WORKERD_PARITY_BLOCKED/);
});
test("03G.8F rejects hosted mode and invalid local marker",async()=>{
 for(const patch of [{mode:"production"},{configuredMarker:"wrong"}])await assert.rejects(verifyReference({...options,...patch}),/scope/);
});
