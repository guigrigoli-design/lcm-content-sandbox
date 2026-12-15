"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{join}=require("node:path"),{createHash}=require("node:crypto");
const root=join(__dirname,".."),audit=require("../docs/03g6p-audit-baseline.json");
const read=p=>readFileSync(join(root,p));
const blob=p=>{const bytes=read(p);return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");};
test("03G.6P local contract blobs remain pinned; no automatic cross-repository sync",()=>{
 for(const [f,sha] of Object.entries(audit.shared))assert.equal(blob("tools/content-review/"+f),sha,f);
 for(const [f,ids] of Object.entries(audit.different)){
  assert.notEqual(ids.sandbox,ids.site,f);assert.equal(blob("tools/content-review/"+f),ids.sandbox,f);
 }
});
test("03G.6P access fixtures match the recorded source-site blobs",()=>{
 for(const [f,sha] of Object.entries(audit.fixtures))assert.equal(blob("tests/fixtures/access-03g6d/"+f),sha,f);
});
test("03G.6P incremental install and suspend retain disposable destination fences",()=>{
 for(const component of audit.installationOrder){
  for(const op of ["install","suspend"]){
   const sql=read("tools/content-review/"+component+"/"+op+".sql").toString();
   assert.match(sql,/current_database\(\)\s*<>\s*'lcm_local_increment'/,component+"/"+op);
   assert.match(sql,/current_setting\('lcm\.preview_stage',\s*true\)\s+is distinct from 'rehearsal'/i);
   assert.match(sql,/pg_try_advisory_xact_lock\(306,\s*614\)/);
  }
 }
});
test("03G.6P audit baseline remains an explicitly blocked local candidate",()=>{
 assert.equal(audit.scope,"disposable-rehearsal-only");assert.equal(audit.deployment,"blocked");
 assert.equal(audit.sandbox.repository,require("../tools/content-review/simulation-scope.cjs").repository);
 assert.equal(new Set(audit.installationOrder).size,6);
 assert(audit.blockers.includes("independent-review"));assert(audit.blockers.includes("joint-suspension-rehearsal"));
});
