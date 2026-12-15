"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{resolve}=require("node:path"),{createHash}=require("node:crypto");
const m=require("../docs/03g7g3-review-candidate.json"),old=require("../docs/03g7a-release-audit.json"),root=resolve(__dirname,"..");
const blob=p=>{const b=readFileSync(resolve(root,p));return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");};
test("03G.7G.3 immutable candidate delta and inherited security baseline match",()=>{
 assert.equal(m.candidate.commit,"b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e");
 assert.equal(m.candidate.incrementalBase,"7c80fe924c378e84a9ff32c65c9350c462788e4e");
 assert.equal(m.candidate.incrementalCommits,78);assert.equal(m.candidate.incrementalFiles,57);
 assert.equal(Object.keys(m.delta).length,57);
 const inherited={...old.criticalBlobs,...old.sql,...Object.fromEntries(Object.entries(old.fixtureBlobs).map(([p,h])=>["tests/fixtures/access-03g6d/"+p,h]))};
 assert.equal(Object.keys(inherited).length,m.historical.pinnedCount);assert.equal(m.historical.pinnedCount,45);
 assert.equal(blob(m.historical.path),m.historical.blob);
 for(const [p,{status,blob:sha}] of Object.entries(m.delta)){
  assert(!Object.hasOwn(inherited,p),p);assert(["added","modified"].includes(status));assert.match(sha,/^[0-9a-f]{40}$/);assert.equal(blob(p),sha,p);
 }
 for(const [p,sha] of Object.entries(inherited))assert.equal(blob(p),sha,p);
 assert.equal(m.candidate.mainComparisonFilesReturned,300);assert.equal(m.candidate.mainComparisonExhaustive,false);
 assert.equal(m.site.integrated,false);
});
test("03G.7G.3 test evidence is linked to exact candidate, not a hosted acceptance",()=>{
 assert.equal(m.evidence.commit,m.candidate.commit);assert.equal(m.evidence.source,"github-actions-completed-success");
 assert.deepEqual(m.evidence.runs.map(x=>x.id),[49598627673,49598627659]);
 assert.equal(m.evidence.runs.reduce((n,x)=>n+Object.keys(x.jobs).length,0),5);
 assert.deepEqual([m.evidence.core,m.evidence.postgres,m.evidence.http,m.evidence.integratedIncremental],[632,146,5,123]);
 assert.equal(m.evidence.integratedOverlapsHistorical,true);
 assert.equal(m.evidence.markers.length,7);assert(m.evidence.markers.includes("PRIVATE_BROWSER_WORKER_PG_OK"));assert(m.evidence.markers.includes("EIGHT_COMPONENT_SUSPENSION_OK"));
 for(const k of ["accessInjectionSimulated","identityProviderFixture","browserReadOnly"])assert.equal(m.evidence[k],true);
 assert.equal(m.evidence.hostedTested,false);
 const plan=require("../docs/03g7f5-private-distribution.json");
 assert.equal(plan.deployment,"blocked");assert.equal(plan.target.status,"unconfigured");assert.equal(plan.invitesEnabled,false);assert.equal(plan.mutationsEnabled,false);
});
test("03G.7G.3 all institutional gates remain blocked pending independent evidence",()=>{
 assert.equal(m.scope,"disposable-rehearsal-only");assert.equal(m.deployment,"blocked");assert.equal(m.independentReview,"pending");
 assert.deepEqual(m.gates.map(g=>g.id),Array.from({length:10},(_,i)=>"G"+String(i+1).padStart(2,"0")));
 for(const g of m.gates){assert.equal(g.hostedApproved,false);assert(g.remaining.length>0);}
 assert.equal(m.gates[8].state,"pending");assert.equal(m.gates[9].state,"pending");
 assert.deepEqual(m.devAudit.unverified,["E07","E08","E09","E10","E11"]);
 assert.deepEqual(m.devAudit.partial,["E03","E12"]);
 assert.equal(m.devAudit.migrationHashesMatched,5);assert.equal(m.devAudit.catalogFingerprintsMatched,21);
});
