"use strict";
// Pure local composition of an already prepared auth page. No fs, deployment or credentials.
const assert=require("node:assert/strict");
const assets=["safety","academic-model","members-model","structure-model","ic-model","intro-model","admin-model","transfer-preview","connected-transport","connected-client","connected-draft","connected-observation","observation-panel","institutional-session","institutional-local-client","admin-editor","institutional-mount"];
function once(s,needle,replacement){assert.equal(s.split(needle).length,2,"BUILD_ANCHOR_CHANGED");return s.replace(needle,replacement);}
function ids(s){return [...s.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(x=>x[1]);}
function compose({html,controller,fragment,mode}){
 assert.equal(mode,"local-test","LOCAL_ONLY");
 assert.ok([html,controller,fragment].every(x=>typeof x==="string"));
 assert.ok(fragment.startsWith('<div id="institutional-admin" hidden inert>'),"PANEL_NOT_LOCKED");
 assert.ok(!/<script\b|<iframe\b|\bon[a-z]+\s*=|fixture-|simulation-submit|connected-token/i.test(fragment),"UNSAFE_PANEL");
 const all=[...ids(html),...ids(fragment)];assert.equal(new Set(all).size,all.length,"DUPLICATE_ID");
 const links='<link rel="stylesheet" href="lcm-admin/panel.css">';
 const scripts=assets.map(x=>'<script src="lcm-admin/'+x+'.js"></script>').join("");
 let page=once(html,"</head>",links+"</head>");
 page=once(page,"</main>","</main>\n"+fragment);
 page=once(page,'<script src="js/auth-dev-page.js"></script>',scripts+'<script src="js/auth-dev-page.js"></script>');
 let js=once(controller,"let inviteEpoch=0,profilesEpoch=0;","let inviteEpoch=0,profilesEpoch=0,adminMount=null;");
 js=once(js,'$("optional-mfa").hidden=s.profile?.role==="administrator";','$("optional-mfa").hidden=s.profile?.role==="administrator";\n adminMount?.synchronize();');
 js=once(js,"const controller=createLcmAuthController(client,render);","const controller=createLcmAuthController(client,render);\n if(LCM_DEV_AUTH.environment==='local-test'){adminMount=LCMInstitutionalAdmin.mount({client,controller,localProposalMode:true});}");
 return Object.freeze({html:page,controller:js,assets:[...assets],deployEnabled:false});
}
module.exports={compose};
