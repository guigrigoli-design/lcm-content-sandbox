"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{join}=require("node:path"),{createHash}=require("node:crypto");
const root=join(__dirname,".."),audit=require("../docs/03g7a-release-audit.json");
const previous=require("../docs/03g6p-audit-baseline.json");
const read=p=>readFileSync(join(root,p));
const blob=p=>{const b=read(p);return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");};
test("03G.7A reviewed critical artifacts and migration fixtures match the pinned baseline",()=>{
 assert.equal(Object.keys(audit.criticalBlobs).length,26);
 assert.equal(Object.keys(audit.sql).length,14);
 for(const [p,h] of Object.entries({...audit.criticalBlobs,...audit.sql})){
  assert.match(h,/^[0-9a-f]{40}$/);assert.equal(blob(p),h,p);
 }
 assert.deepEqual(audit.fixtureBlobs,previous.fixtures);
 for(const [p,h] of Object.entries(audit.fixtureBlobs))assert.equal(blob("tests/fixtures/access-03g6d/"+p),h,p);
});
test("03G.7A seven-component suspension reverses installation and preserves rehearsal gates",()=>{
 assert.deepEqual(audit.installationOrder,[...previous.installationOrder,"distributed-checkpoint"]);
 assert.deepEqual(audit.suspensionOrder,[...audit.installationOrder].reverse());
 assert.deepEqual(require("../tools/content-review/integrated-suspension/plan.cjs").order,audit.suspensionOrder);
 for(const component of audit.installationOrder)for(const op of ["install","suspend"]){
  const p="tools/content-review/"+component+"/"+op+".sql",sql=read(p).toString();
  assert(Object.hasOwn(audit.sql,p));
  assert.match(sql,/current_database\(\)\s*<>\s*'lcm_local_increment'/,p);
  assert.match(sql,/current_setting\('lcm\.preview_stage',\s*true\)\s+is distinct from 'rehearsal'/i,p);
  assert.match(sql,/pg_try_advisory_xact_lock\(306,\s*614\)/,p);
 }
});
test("03G.7A write fixtures cannot be mistaken for an institutional deployment configuration",()=>{
 for(const instance of ["a","b"]){
  const config=JSON.parse(read("tests/integration/wrangler-worker-pg-write-"+instance+".json"));
  assert.equal(config.main,"worker-pg-write-smoke.mjs");
  assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);
  assert.equal(config.vars.LCM_REHEARSAL,"03g6z-local-only");
  assert.equal(config.vars.LCM_INSTANCE,instance.toUpperCase());
  assert.equal(config.routes,undefined);assert.equal(config.account_id,undefined);
  assert.deepEqual(config.hyperdrive.map(x=>x.binding),["QUEUE","RECEIPT","ASSESSMENT"]);
  for(const [i,h] of config.hyperdrive.entries()){
   assert.equal(h.id,String(i+1).repeat(32));
   assert.equal(h.remote,undefined);assert.equal(h.localConnectionString,undefined);
  }
 }
 const runner=read("tests/integration/worker-pg-write-run.cjs").toString();
 assert.match(runner,/"dev","--local","--ip","127\.0\.0\.1"/);
 assert.match(runner,/127\.0\.0\.1:5432\/lcm_local_increment/);
 assert.match(runner,/WORKER_PG_WRITES_OK/);
 assert.equal(audit.scope,"disposable-rehearsal-only");
});
test("03G.7A recorded CI evidence is not institutional approval",()=>{
 assert.equal(audit.sandbox.repository,require("../tools/content-review/simulation-scope.cjs").repository);
 assert.equal(audit.site.repository,"guigrigoli-design/lcm-eceme");
 assert.equal(audit.sandbox.mainComparisonExhaustive,false);
 assert.equal(audit.evidence.source,"github-actions-completed-success");
 assert.deepEqual(Object.keys(audit.evidence.jobs).sort(),["sandbox-core","sandbox-journal","sandbox-real-driver","sandbox-workerd"]);
 assert.equal(audit.evidence.workerUsesSyntheticIdentity,true);
 assert.equal(audit.evidence.browserUsesSyntheticStore,true);
 assert.equal(audit.evidence.hostedHyperdriveTested,false);
 assert.equal(audit.deployment,"blocked");
 assert.deepEqual(audit.gates.map(x=>x.id),Array.from({length:10},(_,i)=>"G"+String(i+1).padStart(2,"0")));
 assert(audit.gates.every(x=>["pending","partial","not-verified"].includes(x.state)));
 assert(audit.gates.some(x=>x.requirement==="independent-review-of-pinned-candidate"));
 assert(audit.gates.some(x=>x.requirement==="explicit-deployment-authorization"));
});
