"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const plan=require("../docs/03g8a-public-reconciliation.json"),pins=require("../docs/03g8b-public-asset-pins.json"),assets=require("./fixtures/site-03g8a/public-assets.json");
const {comparePortal}=require("../tools/content-review/dev-integration/public-regression.cjs");
const {browserRegression}=require("../tools/content-review/dev-integration/public-browser-regression.cjs");
test("03G.8B all 79 independently observed asset pins, no deployed or runtime claim",()=>{
 assert.deepEqual(Object.keys(pins.blobs).sort(),[...assets].sort());
 assert.equal(pins.sourceCommit,plan.source.commit);assert.equal(pins.sourceRepository,plan.source.repository);
 assert.equal(pins.publicManifestBlob,plan.source.publicManifestBlob);
 assert.equal(pins.images,56);assert.equal(pins.imagePrefixesConfirmed,56);
 for(const [p,h] of Object.entries(pins.blobs)){assert.match(h,/^[a-f0-9]{40}$/);if(!p.endsWith(".png"))assert.equal(h,plan.source.textBlobs[p]);}
 assert.equal(pins.connectorByteRehash,false);assert.equal(pins.diagnostic.nativeRuntimeVerified,false);
 assert.equal(pins.assembly,"pending");assert.equal(pins.browser,"pending");
});
function bundle({drift=false,missing=false,extra=false}={}){
 const js=assets.filter(p=>p.endsWith(".js"));
 const before=new Map(assets.map(p=>[p,Buffer.from("synthetic")]));
 const set=(p,v)=>before.set(p,Buffer.from(v));
 set("index.html",js.map(p=>'<script src="'+p+'"></script>').join(""));
 for(const p of js)set(p,"// fixture");
 const data={news:[],researchers:Array.from({length:43},(_,i)=>({name:"Synthetic "+i})),theses:[],publications:Array.from({length:65},(_,i)=>({title:"Paper "+i,subarea_id:4})),ic:{coords:[],docs:[],students:[{},{}]},coordinators:[],intro:{},events:[],domains_info:[],emeriti:[]};
 const endpoints=Object.keys(data).map(k=>[k,k==="domains_info"?"data_domains.json":"data_"+k+".json"]);
 for(const [k,p] of endpoints)set(p,JSON.stringify(data[k]));
 set("js/content-safety.js","const version=1;");
 set("js/app_core.js",`function lcmApp(){return {
 view:"home",lang:"pt",data:{},isLoggedIn:false,currentUser:null,cnpSubView:"coords",
 async init(){for(const [k,p] of ${JSON.stringify(endpoints)})this.data[k]=await (await fetch("./"+p+"?v=1")).json();},
 setLang(l){this.lang=l;},setCnpSubView(v){this.cnpSubView=v;},
 renderCurrentView(){return this.lang+"/"+this.view+"/"+this.cnpSubView+"/"+this.data.publications.map(x=>x.title).join(",")+(typeof drift!=="undefined"?drift:"");},
 handleLogin(){this.isLoggedIn=false;this.currentUser=null;this.loginPass="";this.view="researcher_login";}
 };}`);
 const after=new Map(before);
 after.set("js/content-safety.js",Buffer.from("const version=2;"+(drift?'const drift="unexpected";':"")));
 after.set("data_publications.json",Buffer.from(JSON.stringify(data.publications.map(({subarea_id,...x})=>({domain_id:1,...x})))));
 if(missing)after.set("data_publications.json",Buffer.from("[]"));
 if(extra)after.set("data_news.json",Buffer.from("[{}]"));
 return {summary:{deployment:"blocked"},paths:assets,readOriginal:p=>before.get(p),readAsset:p=>after.get(p)};
}
test("03G.8B VM comparator exercises every view and all buckets on a synthetic paired distribution",async()=>{
 const result=await comparePortal(bundle());
 assert.equal(result.assets,79);assert.equal(result.renderComparisons,45);assert.equal(result.languages,3);
 assert.equal(result.buckets,10);assert.equal(result.legacyLoginDisabled,true);assert.deepEqual(result.counts,{publications:65,researchers:43,students:2,loggedIn:false});
 assert.equal(typeof browserRegression,"function");
});
test("03G.8B VM comparator fails closed on rendered drift, lost records or third modified asset",async()=>{
 await assert.rejects(comparePortal(bundle({drift:true})),/public rendering drift/);
 await assert.rejects(comparePortal(bundle({missing:true})),/Expected values to be strictly deep-equal/);
 await assert.rejects(comparePortal(bundle({extra:true})),/Expected values to be strictly deep-equal/);
});
