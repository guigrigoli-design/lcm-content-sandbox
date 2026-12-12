"use strict";
(function(root){
 const paths=new Set(["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare"]);
 root.LCMDevTransport=Object.freeze({request(url,opt){
  if(location.origin!=="https://lcm-eceme-dev.guigrigoli.workers.dev"||!paths.has(url)||opt?.method!=="POST"||opt.mode!=="same-origin"||opt.redirect!=="error"||opt.credentials!=="omit"||opt.cache!=="no-store")throw Error("TRANSPORT_DENIED");
  // Access cookie is necessary at the trusted edge, not at Supabase.
  return fetch(url,{...opt,credentials:"same-origin"});
 }});
})(globalThis);
