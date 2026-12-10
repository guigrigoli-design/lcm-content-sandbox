/* Read/prepare-only candidate controller. No remote submission or local persistence. */
(function(factory){if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("./model.cjs"));else globalThis.LCMConnectedDraft=factory(globalThis.LCMAdmin);})(function(model){
 "use strict";
 const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
 const paths={intro:"data_intro.json",news:"data_news.json",events:"data_events.json",domains_info:"data_domains.json",researchers:"data_researchers.json",coordinators:"data_coordinators.json",emeriti:"data_emeriti.json",publications:"data_publications.json",theses:"data_theses.json",ic:"data_ic.json"};
 const fail=c=>{throw Error(c);};
 function createConnectedDraft({client}){
  if(typeof client?.invoke!=="function")throw Error("Explicit client required");
  let center=null,sha=null,epoch=0,busy=false;
  const reset=()=>{epoch++;center=null;sha=null;};
  async function load(){
   if(busy)fail("REQUEST_IN_PROGRESS");if(center?.changes().length)fail("UNSAVED_DRAFT");busy=true;const version=++epoch;
   try{const s=await client.invoke("snapshot",{});if(version!==epoch)fail("SESSION_CHANGED");if(s.kind!=="sandbox-admin-snapshot"||!SHA.test(s.sha||"")||s.writeEnabled!==false)fail("INVALID_SNAPSHOT");const next=model.createCenter({data:s.data,assets:s.assets});center=next;sha=s.sha;return {sha,center};}catch(e){if(version===epoch)reset();throw e;}finally{busy=false;}
  }
  async function prepare(){
   if(busy)fail("REQUEST_IN_PROGRESS");if(!center||!sha)fail("LOAD_REQUIRED");
   const diff=center.changes(),keys=[...new Set(diff.map(d=>d.section.startsWith("ic.")?"ic":d.section))];if(keys.length!==1||!Object.hasOwn(paths,keys[0]))fail("ONE_FILE_REQUIRED");
   const k=keys[0],data=center.snapshot()[k],raw=JSON.stringify({path:paths[k],baseSha:sha,content:JSON.stringify(data)}),version=epoch;busy=true;
   try{const p=await client.invoke("prepare",{raw});if(version!==epoch||!center)fail("SESSION_CHANGED");if(JSON.stringify(center.snapshot()[k])!==JSON.stringify(data))fail("DRAFT_CHANGED");
    if(p.kind!=="expanded-review-candidate-v1"||p.repository!=="guigrigoli-design/lcm-content-sandbox"||p.baseSha!==sha||p.path!==paths[k]||!DIGEST.test(p.digest||"")||p.writeEnabled!==false||p.requiresHumanReview!==true||JSON.stringify(p.proposedData)!==JSON.stringify(data))fail("INVALID_CANDIDATE");return p;
   }finally{busy=false;}
  }
  return Object.freeze({load,prepare,reset,current:()=>center?{sha,center}:null});
 }
 return Object.freeze({createConnectedDraft});
});
