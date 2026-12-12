/* DEV preparation client. Explicit transport only; no submission or persistence. */
(function(factory){if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("./connected-client.js"),require("./model.cjs"));else globalThis.LCMInstitutionalDevClient=factory(globalThis.LCMAdminClient,globalThis.LCMAdmin);})(function(http,model){
 "use strict";
 const repository="guigrigoli-design/lcm-eceme",repositoryId=1137151282,environment="development",schema="three-domains-v1",baseRevision="1d04d278528f770bf098d28b4e778600e14f3c6b";
 const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const paths={intro:"data_intro.json",news:"data_news.json",events:"data_events.json",domains_info:"data_domains.json",researchers:"data_researchers.json",coordinators:"data_coordinators.json",emeriti:"data_emeriti.json",publications:"data_publications.json",theses:"data_theses.json",ic:"data_ic.json"};
 const fail=c=>{throw Error(c);},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const identity=x=>x&&x.repository===repository&&x.repositoryId===repositoryId&&x.environment===environment&&x.schema===schema&&x.baseRevision===baseRevision&&!Object.hasOwn(x,"syntheticOnly")&&x.writeEnabled===false&&x.deployEnabled===false;
 function create(config){
  if(config?.mode!=="development"||!DIGEST.test(config.expectedDigest||"")||typeof config.request!=="function"||typeof config.getToken!=="function")fail("DEV_CONFIG_REQUIRED");
  let center=null,sha=null,epoch=0,busy=false;
  const reset=()=>{epoch++;center=null;sha=null;httpClient.invalidate();};
  const httpClient=http.createClient({request:config.request,getToken:config.getToken,onAuthFailure:()=>{reset();config.onAuthFailure?.();}});
  async function guarded(fn){if(busy)fail("REQUEST_IN_PROGRESS");busy=true;const v=epoch;try{return await fn(()=>{if(v!==epoch)fail("SESSION_CHANGED");});}finally{busy=false;}}
  const envelope=(kind,extra)=>JSON.stringify({kind,repository,repositoryId,environment,schema,baseRevision,snapshotDigest:sha,...extra});
  const proposal=(p,kind)=>{if(!identity(p)||p.kind!==kind||p.snapshotDigest!==sha||!DIGEST.test(p.digest||"")||!UUID.test(p.actorId||"")||p.requiresHumanReview!==true)fail("INVALID_PROPOSAL");};
  async function load(){return guarded(async check=>{
   if(center?.changes().length)fail("UNSAVED_DRAFT");
   try{const s=await httpClient.invoke("snapshot",{});check();
    if(!identity(s)||s.kind!=="institutional-dev-prepared-snapshot-v1"||s.snapshotDigest!==config.expectedDigest)fail("INVALID_SNAPSHOT");
    const body=Object.fromEntries(["kind","repository","repositoryId","baseRevision","schema","environment","data","assets"].map(k=>[k,s[k]]));
    const digest=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(body)))),v=>v.toString(16).padStart(2,"0")).join("");check();if(digest!==config.expectedDigest)fail("INVALID_SNAPSHOT");
    center=model.createCenter({data:s.data,assets:s.assets});sha=s.snapshotDigest;return {sha,center};
   }catch(e){reset();throw e;}
  });}
  async function prepareEditorial(){return guarded(async check=>{
   if(!center)fail("LOAD_REQUIRED");
   const keys=[...new Set(center.changes().map(d=>d.section.startsWith("ic.")?"ic":d.section))];
   if(keys.length!==1||!Object.hasOwn(paths,keys[0]))fail("ONE_FILE_REQUIRED");
   const k=keys[0],baseline=center.snapshot(),raw=envelope("institutional-dev-editorial-request-v1",{path:paths[k],content:JSON.stringify(baseline[k])});
   const p=await httpClient.invoke("prepare",{raw});check();
   if(!same(center.snapshot(),baseline))fail("DRAFT_CHANGED");
   proposal(p,"institutional-dev-editorial-proposal-v1");
   if(p.path!==paths[k]||!same(p.proposedData,baseline[k]))fail("INVALID_PROPOSAL");
   return p;
  });}
  async function prepareAdmission({index,domain_id,role,photo}){return guarded(async check=>{
   if(!center||center.changes().length)fail("CLEAN_BASE_REQUIRED");
   const baseline=center.snapshot(),student=baseline.ic.students[index];
   if(!Number.isSafeInteger(index)||index<0||!student||![1,2,3].includes(domain_id))fail("INVALID_ADMISSION");
   const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(student)));check();
   const studentDigest=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
   const p=await httpClient.invoke("prepareAdmission",{raw:envelope("institutional-dev-admission-request-v1",{index,domain_id,role,photo,studentDigest})});check();
   if(!same(center.snapshot(),baseline))fail("DRAFT_CHANGED");
   proposal(p,"institutional-dev-admission-proposal-v1");
   const f=p.proposedFiles,h=p.history;
   if(p.atomicFilesRequired!==true||p.admissionEffective!==false||h?.studentDigest!==studentDigest||h.sourceIndex!==index||!same(h.student,student)||!f||Object.keys(f).length!==2||!f["data_ic.json"]||!Array.isArray(f["data_researchers.json"]))fail("INVALID_ADMISSION");
   const next={...baseline,ic:f["data_ic.json"],researchers:f["data_researchers.json"]};
   model.createCenter({data:next,assets:center.assets()});
   const a=next.researchers.at(-1);
   if(!same(next.ic,{...baseline.ic,students:baseline.ic.students.filter((_,i)=>i!==index)})||next.researchers.length!==baseline.researchers.length+1||!same(next.researchers.slice(0,-1),baseline.researchers)||a.name!==student.name||a.domain_id!==domain_id||!same(a.role,role)||a.photo!==photo||!same(a,h.admittedResearcher))fail("INVALID_ADMISSION");
   return p;
  });}
  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,current:()=>center?{sha,center}:null});
 }
 return Object.freeze({create});
});
