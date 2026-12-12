"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {review}=require("../tools/migration/review-dev-config.cjs"),dev=require("../tools/migration/wrangler.dev-static.candidate.json");
const input={dev,prod:{name:"lcm-eceme-prod",assets:{directory:"./dist"}},release:{name:"lcm-eceme-prod",assets:{directory:"./dist-auth-release"}},authConfig:{url:"https://myfgimscxvczmkhxunij.supabase.co",publishableKey:"sb_publishable_synthetic",environment:"development",presentation:"institutional",invitesEnabled:false}};
test("separate static DEV candidate does not claim hosted isolation",()=>{const r=review(input);assert.equal(r.deployEnabled,false);assert.equal(r.hostedIsolationVerified,false);assert.equal(r.backendIncluded,false);});
test("reject shared worker, public exposure, wrong distribution, routes, bindings and production auth",()=>{
 for(const d of [{name:"lcm-eceme-prod"},{workers_dev:true},{preview_urls:true},{assets:{...dev.assets,directory:"./dist-auth-release"}},{routes:[{pattern:"cienciasmilitares.org/*"}]},{kv_namespaces:[]}])assert.throws(()=>review({...input,dev:{...dev,...d}}));
 for(const a of [{url:"https://fskzxgkvblyltxkkjmqs.supabase.co"},{environment:"production-candidate"},{invitesEnabled:true},{publishableKey:"sb_secret_synthetic"},{serviceRoleKey:"synthetic"}])assert.throws(()=>review({...input,authConfig:{...input.authConfig,...a}}));
});
