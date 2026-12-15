"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{resolve}=require("node:path"),{createHash}=require("node:crypto");
const plan=require("../docs/03g7h-deployment-readiness.json"),review=require("../docs/03g7g3-review-candidate.json"),distribution=require("../docs/03g7f5-private-distribution.json");
const root=resolve(__dirname,".."),blob=p=>{const b=readFileSync(resolve(root,p));return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");};
test("03G.7H planning is NO-GO and binds reviewed candidates without inventing an integrated release",()=>{
 assert.equal(plan.scope,"planning-only");assert.equal(plan.deployment,"blocked");assert.equal(plan.currentDecision,"NO_GO");
 assert.equal(plan.candidate.sandbox,review.candidate.commit);assert.equal(plan.candidate.site,review.site.candidate);
 assert.equal(plan.candidate.reviewPacket,"9179bf9801f49cbabe4262988ce4190e73260bf0");
 assert.equal(blob("docs/03g7g3-review-candidate.json"),plan.candidate.reviewManifestBlob);
 assert.equal(plan.candidate.integratedRelease,null);
 assert.equal(plan.target.environment,"DEV");assert.equal(plan.target.worker,distribution.target.worker);
 assert.equal(plan.target.projectRef,distribution.target.projectRef);assert.equal(plan.target.hostedChangesAuthorized,false);
 assert.equal(review.independentReview,"pending");assert(review.gates.every(g=>!g.hostedApproved));
 for(const k of ["productionAccess","merge","invitesEnabled","editorialMutationsEnabled","automaticRetry","automaticRollback","automaticApproval"])assert.equal(plan.invariants[k],false,k);
 for(const k of ["existingUsersPreserved","publicPortalPreserved"])assert.equal(plan.invariants[k],true,k);
});
test("03G.7H hosted validation and restricted availability require distinct authorization and evidence",()=>{
 const ids=plan.prerequisites.map(p=>p.id);
 assert.deepEqual(ids,Array.from({length:12},(_,i)=>"P"+String(i+1).padStart(2,"0")));
 assert(plan.prerequisites.every(p=>p.state==="pending"&&p.evidence.length>0&&p.gates.every(g=>review.gates.some(x=>x.id===g))));
 const stages=Object.fromEntries(plan.phases.map(p=>[p.id,p]));
 assert.deepEqual(plan.phases.map(p=>p.id),["H0","H1","H2","H3","H4","H5"]);
 for(const p of plan.phases){assert.equal(new Set(p.requires).size,p.requires.length);assert(p.requires.every(x=>ids.includes(x)));}
 for(const k of ["H0","H1","H2"])assert.equal(stages[k].writes,false);
 // The first hosted validation cannot require its own future output.
 assert.deepEqual(stages.H3.requires,ids.slice(0,9));assert.equal(stages.H3.writes,true);assert.equal(stages.H3.state,"blocked");
 assert.deepEqual(stages.H4.requires,ids);assert.equal(stages.H4.writes,true);assert.equal(stages.H4.state,"blocked");
 assert.equal(stages.H5.state,"excluded");
 assert.equal(plan.phases.filter(p=>p.state==="in-progress").length,1);
 assert.equal(stages.H0.state,"in-progress");
});
test("03G.7H no acceptance test is recorded as passed and critical stop conditions are retained",()=>{
 assert.deepEqual(plan.acceptanceChecks.map(t=>t.id),Array.from({length:12},(_,i)=>"T"+String(i+1).padStart(2,"0")));
 assert(plan.acceptanceChecks.every(t=>t.state==="not-run"));
 for(const s of ["wrong-project-or-worker","unreviewed-artifact-or-baseline-drift","missing-or-expired-authorization","unexpected-public-route-or-private-asset-exposure","failed-auth-or-privilege-isolation","invite-or-editorial-mutation-enabled","unexpected-user-or-data-change","unconfirmed-transaction-outcome","unavailable-backup-or-unverified-recovery","missing-required-telemetry-or-evidence"])assert(plan.stopConditions.includes(s));
});
