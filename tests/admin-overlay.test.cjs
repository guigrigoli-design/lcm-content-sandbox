"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {prepareOverlay,blob}=require("../tools/migration/prepare-admin-overlay.cjs"),plan=require("../tools/migration/admin-overlay-plan.json");
const root=path.resolve(__dirname,"..");
function setup(){
 const inventory=structuredClone(plan),data=new Map();
 for(const e of inventory.items){
  const b=e.side==="source"?fs.readFileSync(path.join(root,e.path)):Buffer.from(e.path==="auth-dev.html"?'<html><head></head><body><main><p id="status"></p></main><script src="js/auth-dev-page.js"></script></body></html>':'let inviteEpoch=0,profilesEpoch=0; function render(s){$("optional-mfa").hidden=s.profile?.role==="administrator";} const controller=createLcmAuthController(client,render);');
  if(e.side==="source")assert.equal(blob(b),e.blob); // unchanged source modules at pinned revision
  e.blob=blob(b);data.set(e.side+":"+e.path,b);
 }
 return {inventory,read:(side,p)=>data.get(side+":"+p)};
}
test("local overlay is exact 19 files, no fixture, credential, server or deployment artifact",()=>{
 const d=setup(),r=prepareOverlay(d);assert.equal(r.files.size,19);assert.equal(r.report.completeDistribution,false);assert.equal(r.report.deployEnabled,false);assert.equal(Object.keys(r.report.sha256).length,19);
 assert.ok([...r.files.keys()].every(p=>p==="auth-dev.html"||p==="js/auth-dev-page.js"||p.startsWith("lcm-admin/")));
 assert.match(r.files.get("auth-dev.html").toString(),/id="lcm-admin-status"/);
});
test("reject source drift, target drift, unexpected output and missing asset",()=>{
 const d=setup();
 for(const side of ["source","target"])assert.throws(()=>prepareOverlay({...d,read:(s,p)=>s===side?Buffer.from("changed"):d.read(s,p)}),/BLOB_MISMATCH/);
 const n=structuredClone(d.inventory);n.items.find(e=>e.output).output="wrangler.jsonc";assert.throws(()=>prepareOverlay({...d,inventory:n}),/DISALLOWED_OUTPUT/);
 const m=structuredClone(d.inventory);m.items=m.items.filter(e=>e.output!=="lcm-admin/panel.css");assert.throws(()=>prepareOverlay({...d,inventory:m}),/ASSET_SET_MISMATCH/);
});
