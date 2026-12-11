"use strict";
// Configuration review only. No Wrangler invocation, network, build or deployment.
const assert=require("node:assert/strict");
const DEV="https://myfgimscxvczmkhxunij.supabase.co",PROD="https://fskzxgkvblyltxkkjmqs.supabase.co";
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function review({dev,prod,release,authConfig}){
 assert(exact(dev,["name","compatibility_date","workers_dev","preview_urls","assets"]),"DEV_CONFIG_FIELDS");
 assert.equal(dev.name,"lcm-eceme-dev","DEV_WORKER_IDENTITY");
 assert.equal(dev.compatibility_date,"2026-12-07");
 assert.equal(dev.workers_dev,false,"DEV_PUBLIC_URL");
 assert.equal(dev.preview_urls,false,"DEV_PREVIEW_URL");
 assert(exact(dev.assets,["directory","not_found_handling"]),"DEV_ASSET_FIELDS");
 assert.equal(dev.assets.directory,"./dist-auth-preview","DEV_DIRECTORY");
 assert.equal(dev.assets.not_found_handling,"none");
 for(const [config,directory] of [[prod,"./dist"],[release,"./dist-auth-release"]]){
  assert.equal(config?.name,"lcm-eceme-prod","PROD_WORKER_IDENTITY");
  assert.equal(config?.assets?.directory,directory,"PROD_DIRECTORY");
  assert.notEqual(dev.name,config.name,"WORKER_COLLISION");
  assert.notEqual(dev.assets.directory,config.assets.directory,"ASSET_COLLISION");
 }
 assert(exact(authConfig,["url","publishableKey","environment","presentation","invitesEnabled"]),"AUTH_FIELDS");
 assert.equal(authConfig.url,DEV,"AUTH_NOT_DEV");
 assert.notEqual(authConfig.url,PROD);
 assert.equal(authConfig.environment,"development");
 assert.equal(authConfig.presentation,"institutional");
 assert.equal(authConfig.invitesEnabled,false,"INVITATIONS_MUST_STAY_CLOSED");
 assert(typeof authConfig.publishableKey==="string"&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(authConfig.publishableKey),"PUBLISHABLE_KEY_REQUIRED");
 return {kind:"lcm-dev-static-config-review-v1",worker:dev.name,assets:dev.assets.directory,environment:"development",invitesEnabled:false,workersDev:false,previewUrls:false,staticOnly:true,backendIncluded:false,hostedIsolationVerified:false,deployEnabled:false};
}
module.exports={review};
