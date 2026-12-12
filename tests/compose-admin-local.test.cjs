"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {compose}=require("../tools/migration/compose-admin-local.cjs");
const fragment=fs.readFileSync(require("node:path").join(__dirname,"../tools/admin-center/institutional-panel.html"),"utf8");
const html='<html><head></head><body><main><p id="status"></p></main><script src="js/auth-dev-page.js"></script></body></html>';
const controller='let inviteEpoch=0,profilesEpoch=0; function render(s){$("optional-mfa").hidden=s.profile?.role==="administrator";} const controller=createLcmAuthController(client,render);';
const input={html,controller,fragment,mode:"local-test"};
test("local composition retains host status and uses one existing controller",()=>{const r=compose(input);assert.equal(r.deployEnabled,false);assert.equal(r.assets.length,17);assert.match(r.html,/id="status"/);assert.match(r.html,/id="lcm-admin-status"/);assert.equal(r.controller.match(/createLcmAuthController\(/g).length,1);assert.match(r.controller,/adminMount\?\.synchronize/);assert.match(r.controller,/environment==='local-test'/);});
test("fail closed on mode, anchor drift, ID collision and simulation controls",()=>{for(const extra of [{mode:"development"},{html:html.replace("</main>","")},{fragment:fragment.replace("lcm-admin-status","status")},{fragment:fragment+"<button id='fixture-admin'>x</button>"},{controller:controller.replace("inviteEpoch","changed")}])assert.throws(()=>compose({...input,...extra}));});
