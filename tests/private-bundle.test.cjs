"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {scope,validateMetafile,run}=require("../tools/content-review/dev-integration/private-bundle.cjs");
const m=require("../docs/03g8d-integrated-inventory.json");
function fixture(){
 const entry="lcm-private-rehearsal-entry.mjs",pg="tools/runtime-deps/node_modules/pg/lib/index.js";
 const inputs=Object.fromEntries([entry,...Object.keys(m.server.modules),pg].map(p=>[p,{imports:[]}]));
 return {inputs,outputs:{"lcm-private-rehearsal.cjs":{entryPoint:entry,bytes:100,inputs:{[pg]:{bytesInOutput:10}},imports:[{path:"node:crypto",external:true}]}}};
}
test("03G.8E bundle metadata accepts only pinned internal and npm paths",()=>{
 const stats=validateMetafile(fixture());assert.equal(stats.internal,19);assert.deepEqual(stats.npmBundled,["node_modules/pg"]);assert.deepEqual(stats.externals,["node:crypto"]);
});
test("03G.8E refuses unexpected input, output, external and missing closure",()=>{
 for(const p of ["docs/private.md","tests/fixture.cjs","data_news.json","tools/runtime-deps/node_modules/unknown/index.js","../escape.js"]){const x=fixture();x.inputs[p]={imports:[]};assert.throws(()=>validateMetafile(x),/PRIVATE_BUNDLE_BLOCKED/);}
 const a=fixture();delete a.inputs[Object.keys(m.server.modules)[0]];assert.throws(()=>validateMetafile(a),/closure/);
 const b=fixture();b.outputs["extra.js"]={};assert.throws(()=>validateMetafile(b),/output/);
 const c=fixture();c.outputs["lcm-private-rehearsal.cjs"].imports.push({path:"remote-package",external:true});assert.throws(()=>validateMetafile(c),/external/);
});
test("03G.8E rejects hosted scope before installed dependencies are loaded",async()=>{
 assert.throws(()=>scope({mode:"production",configuredMarker:"03g8e-bundle-only"}),/scope/);
 await assert.rejects(run({mode:"local-test",configuredMarker:"wrong"}),/scope/);
});
