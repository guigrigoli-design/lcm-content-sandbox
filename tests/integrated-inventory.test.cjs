"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verifyInventory}=require("../tools/content-review/dev-integration/integrated-inventory.cjs");
const plan=require("../docs/03g8d-integrated-inventory.json");
const options={mode:"local-test",configuredMarker:"03g8d-inventory-only"};
test("03G.8D pinned literal dependency closure and lockfile inventory",()=>{
 assert.deepEqual(verifyInventory(options),{stage:"03g8d-inventory-only",publicAssets:79,privateAssets:3,serverModules:19,npmPackages:14,hostedEntrypoint:null,deployment:"blocked",literalImportClosure:true,bundlerVerified:false});
});
test("03G.8D manifest drift rejects modified pins, roots, foreign files and hosted entrypoint",()=>{
 for(const patch of [{hostedEntrypoint:"worker.mjs"},{deployment:"allowed"},{server:{...plan.server,modules:{...plan.server.modules,"js/content-safety.js":"0".repeat(40)}}},{server:{...plan.server,roots:plan.server.roots.slice(1)}},{server:{...plan.server,modules:{...plan.server.modules,"tests/fixture.cjs":"0".repeat(40)}}},{privateAssets:{...plan.privateAssets,"/extra":{path:"docs/private.md",gitBlob:"0".repeat(40)}}}])
 assert.throws(()=>verifyInventory({...options,plan:{...plan,...patch}}),/INTEGRATED_INVENTORY_BLOCKED/);
});
test("03G.8D refuses hosted mode and invalid marker",()=>{
 for(const patch of [{mode:"production"},{configuredMarker:"wrong"}])assert.throws(()=>verifyInventory({...options,...patch}),/INTEGRATED_INVENTORY_BLOCKED:scope/);
});
