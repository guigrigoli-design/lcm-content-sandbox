"use strict";
// Offline comparison of the actual public renderer, not a deployment or HTTP server.
const assert=require("node:assert/strict"),vm=require("node:vm");
const {createHash}=require("node:crypto");
const {prepareFromLocalGit}=require("./public-reconciliation.cjs");
const plan=require("../../../docs/03g8a-public-reconciliation.json");
const pins=require("../../../docs/03g8b-public-asset-pins.json");
const sha=b=>createHash("sha256").update(b).digest("hex");
const decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b);
const langs=["pt","en","es"],subviews=["coords","docs","students"];
const views=["home","domains","emeriti","leadership","all_researchers","cnp","theses","publications","events","contact","researcher_login","researcher_area"];
const endpoints={news:"data_news.json",researchers:"data_researchers.json",theses:"data_theses.json",publications:"data_publications.json",ic:"data_ic.json",coordinators:"data_coordinators.json",intro:"data_intro.json",events:"data_events.json",domains_info:"data_domains.json",emeriti:"data_emeriti.json"};
async function snapshot(read,paths){
 const allowed=new Set(paths),readText=p=>{assert(allowed.has(p),p);return decode(read(p));};
 const index=readText("index.html");
 const scripts=[...index.matchAll(/<script[^>]*src=["']([^"']+)["']/g)].map(m=>m[1]).filter(p=>!/^https?:/.test(p));
 assert.equal(scripts.length,12);assert.equal(new Set(scripts).size,12);
 assert.deepEqual([...scripts].sort(),paths.filter(p=>p.endsWith(".js")).sort());
 const requested=[];
 const ctx=vm.createContext({URL,setTimeout:fn=>fn(),fetch:async url=>{
  const match=/^\.\/(data_[a-z_]+\.json)\?v=\d+$/.exec(url);
  assert(match&&Object.values(endpoints).includes(match[1]),"unexpected fetch");
  requested.push(match[1]);return {ok:true,json:async()=>JSON.parse(readText(match[1]))};
 }},{codeGeneration:{strings:false,wasm:false}});
 for(const p of scripts)new vm.Script(readText(p),{filename:p}).runInContext(ctx,{timeout:2000});
 await vm.runInContext("globalThis.app=lcmApp();app.init()",ctx,{timeout:2000});
 assert.deepEqual(requested.sort(),Object.values(endpoints).sort(),"public fetches");
 for(const [key,p] of Object.entries(endpoints)){
  assert.equal(vm.runInContext("JSON.stringify(app.data["+JSON.stringify(key)+"])",ctx),JSON.stringify(JSON.parse(readText(p))),"bucket "+key);
 }
 const render={};
 for(const lang of langs){
  vm.runInContext("app.setLang("+JSON.stringify(lang)+")",ctx,{timeout:2000});
  for(const view of views){
   const html=vm.runInContext("app.view="+JSON.stringify(view)+";app.renderCurrentView()",ctx,{timeout:2000});
   assert(typeof html==="string"&&html.trim(),"empty "+lang+"/"+view);render[lang+"/"+view]=sha(html);
  }
  for(const sub of subviews){
   const html=vm.runInContext("app.view='cnp';app.setCnpSubView("+JSON.stringify(sub)+");app.renderCurrentView()",ctx,{timeout:2000});
   assert(typeof html==="string"&&html.trim(),"empty cnp");render[lang+"/cnp/"+sub]=sha(html);
  }
 }
 const state=JSON.parse(vm.runInContext("JSON.stringify({publications:app.data.publications.length,researchers:app.data.researchers.length,students:app.data.ic.students.length,loggedIn:app.isLoggedIn})",ctx));
 assert.deepEqual(state,{publications:65,researchers:43,students:2,loggedIn:false});
 const denied=vm.runInContext("app.loginEmail='synthetic@example.invalid';app.loginPass='fixture';app.handleLogin();!app.isLoggedIn&&app.currentUser===null&&app.loginPass===''&&app.view==='researcher_login'",ctx,{timeout:2000});
 assert.equal(denied,true,"legacy login must remain disabled");
 return {render,state,requests:requested.length};
}
async function comparePortal(bundle){
 assert.equal(bundle.summary.deployment,"blocked");assert.deepEqual([...bundle.paths].sort(),Object.keys(pins.blobs).sort());
 const changed=bundle.paths.filter(p=>!bundle.readOriginal(p).equals(bundle.readAsset(p))).sort();
 assert.deepEqual(changed,[...plan.changes].sort());
 const a=await snapshot(bundle.readOriginal,bundle.paths),b=await snapshot(bundle.readAsset,bundle.paths);
 assert.deepEqual(b.render,a.render,"public rendering drift");
 assert.deepEqual(b.state,a.state);
 return Object.freeze({assets:bundle.paths.length,changed,renderComparisons:Object.keys(a.render).length,languages:langs.length,buckets:b.requests,counts:b.state,legacyLoginDisabled:true,mode:"native-node-vm",deployment:"blocked"});
}
async function run(sourceDirectory){
 const bundle=prepareFromLocalGit({mode:"local-test",configuredMarker:plan.stage,sourceDirectory});
 return comparePortal(bundle);
}
module.exports={comparePortal,run};
if(require.main===module){
 if(process.argv.length!==3)throw Error("Usage: node tools/content-review/dev-integration/public-regression.cjs /absolute/local/site-repository");
 run(process.argv[2]).then(r=>process.stdout.write(JSON.stringify(r,null,2)+"\n"),()=>{process.stderr.write("PUBLIC_REGRESSION_BLOCKED\n");process.exitCode=1;});
}
