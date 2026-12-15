"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verifyPlan,ciScope}=require("../tools/content-review/dev-integration/migration-recovery.cjs"),p=require("../docs/03g8l-migration-recovery.json");
const opts={mode:"local-test",configuredMarker:p.stage};
test("03G.8L five historical migrations and eight reversible suspension references remain pinned",()=>assert.deepEqual(verifyPlan(opts),{stage:p.stage,history:5,components:8,pins:Object.keys(p.pins).length,hostedAuthorized:false,decision:"NO_GO"}));
test("03G.8L rejects hosted mode and fabricated authorization",()=>{assert.throws(()=>verifyPlan({...opts,mode:"production"}),/scope/);assert.throws(()=>verifyPlan({...opts,candidate:{...p,institutional:{...p.institutional,authorization:"yes"}}}),/scope/);});
test("03G.8L restore gate rejects nonlocal targets or missing CI container identity",()=>{const env={GITHUB_REPOSITORY:p.source.repository,GITHUB_REPOSITORY_ID:"1489289295",LCM_RECOVERY_CI:"yes",PGHOST:"127.0.0.1",PGDATABASE:"lcm_local_ci",LCM_POSTGRES_CONTAINER:"a".repeat(64)};assert.doesNotThrow(()=>ciScope(env));for(const patch of [{PGHOST:"example.invalid"},{PGDATABASE:"postgres"},{LCM_POSTGRES_CONTAINER:""},{GITHUB_REPOSITORY_ID:"0"}])assert.throws(()=>ciScope({...env,...patch}),/ci/);});
