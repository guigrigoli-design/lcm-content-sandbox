"use strict";
// Compose a separate DEV-only editor from reviewed local overlay; do not change the RC.
const assert=require("node:assert/strict"),{compose}=require("./compose-admin-local.cjs");
function once(s,a,b){assert.equal(s.split(a).length,2,"DEV_BUILD_ANCHOR_CHANGED");return s.replace(a,b);}
const removed=["connected-transport","connected-draft","connected-observation","observation-panel","institutional-local-client","transfer-preview"];
function composeDev({html,controller,fragment,editor,digest}){
 assert.match(digest,/^[a-f0-9]{64}$/);
 const r=compose({html,controller,fragment,mode:"local-test"});
 let page=r.html;
 for(const a of removed)page=once(page,'<script src="lcm-admin/'+a+'.js"></script>',"");
 page=once(page,'<script src="lcm-admin/admin-editor.js"></script>','<script src="lcm-admin/dev-transport.js"></script><script src="lcm-admin/dev-client.js"></script><script src="lcm-admin/dev-baseline.js"></script><script src="lcm-admin/admin-editor.js"></script>');
 page=once(page,'<div id="institutional-admin" hidden inert><h2>Central Administrativa</h2>','<div id="institutional-admin" hidden inert><h2>Central Administrativa — DEV</h2><p>Homologação restrita. Somente preparação de propostas.</p>');
 const js=once(r.controller,"if(LCM_DEV_AUTH.environment==='local-test')","if(LCM_DEV_AUTH.environment==='development'&&LCM_DEV_AUTH.url==='https://myfgimscxvczmkhxunij.supabase.co'&&LCM_DEV_AUTH.invitesEnabled===false&&location.origin==='https://lcm-eceme-dev.guigrigoli.workers.dev')");
 let e=once(editor,'if(localProposalMode&&(!institutional||simulation||location.protocol!=="http:"||location.hostname!=="127.0.0.1"||!location.port))throw Error("LOCAL_ONLY");','if(!localProposalMode||!institutional||simulation||location.origin!=="https://lcm-eceme-dev.guigrigoli.workers.dev")throw Error("DEV_ONLY");');
 e=once(e,'LCMInstitutionalLocalClient.create({mode:"local-test",request:LCMConnectedTransport.request,','LCMInstitutionalDevClient.create({mode:"development",expectedDigest:LCMDevBaseline.digest,request:LCMDevTransport.request,');
 return {html:page,controller:js,editor:e,baseline:'globalThis.LCMDevBaseline=Object.freeze({digest:'+JSON.stringify(digest)+'});\n',assets:[...r.assets.filter(a=>!removed.includes(a)),"dev-transport","dev-client","dev-baseline"],deployEnabled:false};
}
module.exports={composeDev};
