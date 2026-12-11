/* Read/prepare-only candidate controller. No remote submission or local persistence. */
(function(factory){if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("./model.cjs"));else globalThis.LCMConnectedDraft=factory(globalThis.LCMAdmin);})(function(model){
 "use strict";
 const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
 const paths={intro:"data_intro.json",news:"data_news.json",events:"data_events.json",domains_info:"data_domains.json",researchers:"data_researchers.json",coordinators:"data_coordinators.json",emeriti:"data_emeriti.json",publications:"data_publications.json",theses:"data_theses.json",ic:"data_ic.json"};
 const fail=c=>{throw Error(c);};
 function createConnectedDraft({client,enableSubmission=false}){
  if(typeof client?.invoke!=="function"||typeof enableSubmission!=="boolean")throw Error("Explicit client required");
  let center=null,sha=null,epoch=0,busy=false,prepared=null,submission=null;const attempted=new Set();
  const reset=()=>{epoch++;center=null;sha=null;prepared=null;submission=null;};
  async function load(){
   if(busy)fail("REQUEST_IN_PROGRESS");if(center?.changes().length)fail("UNSAVED_DRAFT");busy=true;const version=++epoch;prepared=null;submission=null;
   try{const s=await client.invoke("snapshot",{});if(version!==epoch)fail("SESSION_CHANGED");if(s.kind!=="sandbox-admin-snapshot"||!SHA.test(s.sha||"")||s.writeEnabled!==false)fail("INVALID_SNAPSHOT");const next=model.createCenter({data:s.data,assets:s.assets});center=next;sha=s.sha;return {sha,center};}catch(e){if(version===epoch)reset();throw e;}finally{busy=false;}
  }
  async function prepare(){
   if(busy)fail("REQUEST_IN_PROGRESS");if(!center||!sha)fail("LOAD_REQUIRED");
   const diff=center.changes(),keys=[...new Set(diff.map(d=>d.section.startsWith("ic.")?"ic":d.section))];if(keys.length!==1||!Object.hasOwn(paths,keys[0]))fail("ONE_FILE_REQUIRED");
   prepared=null;submission=null;const k=keys[0],data=center.snapshot()[k],raw=JSON.stringify({path:paths[k],baseSha:sha,content:JSON.stringify(data)}),version=epoch;busy=true;
   try{const p=await client.invoke("prepare",{raw});if(version!==epoch||!center)fail("SESSION_CHANGED");if(JSON.stringify(center.snapshot()[k])!==JSON.stringify(data))fail("DRAFT_CHANGED");
    if(p.kind!=="expanded-review-candidate-v1"||p.repository!=="guigrigoli-design/lcm-content-sandbox"||p.baseSha!==sha||p.path!==paths[k]||!DIGEST.test(p.digest||"")||p.writeEnabled!==false||p.requiresHumanReview!==true||JSON.stringify(p.proposedData)!==JSON.stringify(data))fail("INVALID_CANDIDATE");prepared={raw,digest:p.digest,baseline:JSON.stringify(center.snapshot()),version};return p;
   }finally{busy=false;}
  }
  async function rehearse(confirmedDigest){
   if(busy)fail("REQUEST_IN_PROGRESS");if(!prepared||!center||confirmedDigest!==prepared.digest||prepared.version!==epoch||JSON.stringify(center.snapshot())!==prepared.baseline)fail("PREPARE_AGAIN");
   const p=prepared;prepared=null;submission=null;busy=true;
   try{const m=await client.invoke("rehearse",{raw:p.raw,confirmedDigest});if(p.version!==epoch||!center||JSON.stringify(center.snapshot())!==p.baseline)fail("DRAFT_CHANGED");
    if(m.kind!=="expanded-write-intent-rehearsal-v1"||m.repository!=="guigrigoli-design/lcm-content-sandbox"||m.baseSha!==sha||m.path!==JSON.parse(p.raw).path||m.candidateDigest!==confirmedDigest||!DIGEST.test(m.contentDigest||"")||m.remoteEffects!==false||m.writeEnabled!==false||m.requiresHumanReview!==true)fail("INVALID_MANIFEST");const manifestDigest=await hash(m);if(p.version!==epoch||!center||JSON.stringify(center.snapshot())!==p.baseline)fail("DRAFT_CHANGED");submission={...p,kind:"editorial",manifestDigest};return m;
   }finally{busy=false;}
  }
  async function prepareAdmission({index,domain_id,role,photo}){
   if(busy)fail("REQUEST_IN_PROGRESS");if(!center||!sha||center.changes().length)fail("CLEAN_BASE_REQUIRED");
   const baseline=JSON.stringify(center.snapshot()),data=JSON.parse(baseline),student=data.ic.students[index],version=epoch;
   if(!Number.isSafeInteger(index)||index<0||!student||![1,2,3].includes(domain_id))fail("INVALID_ADMISSION");
   busy=true;prepared=null;submission=null;
   try{
    const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(student))),studentDigest=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
    const raw=JSON.stringify({baseSha:sha,index,studentDigest,domain_id,role,photo});
    const p=await client.invoke("prepareAdmission",{raw});
    if(version!==epoch||!center||JSON.stringify(center.snapshot())!==baseline)fail("DRAFT_CHANGED");
    if(p.kind!=="ic-admission-candidate-v1"||p.repository!=="guigrigoli-design/lcm-content-sandbox"||p.baseSha!==sha||!DIGEST.test(p.digest||"")||p.writeEnabled!==false||p.requiresHumanReview!==true||p.atomicFilesRequired!==true||p.history?.studentDigest!==studentDigest||JSON.stringify(p.history.student)!==JSON.stringify(student)||p.history.sourceIndex!==index||p.history.admittedResearcher?.domain_id!==domain_id)fail("INVALID_ADMISSION");
    const f=p.proposedFiles;if(!f||Object.keys(f).length!==2||!f["data_ic.json"]||!Array.isArray(f["data_researchers.json"]))fail("INVALID_ADMISSION");
    const next={...data,ic:f["data_ic.json"],researchers:f["data_researchers.json"]};model.createCenter({data:next,assets:center.assets()});
    if(JSON.stringify(next.ic)!==JSON.stringify({...data.ic,students:data.ic.students.filter((_,i)=>i!==index)})||JSON.stringify(next.researchers.slice(0,-1))!==JSON.stringify(data.researchers)||next.researchers.length!==data.researchers.length+1)fail("INVALID_ADMISSION");
    const admitted=next.researchers.at(-1);if(admitted.name!==student.name||admitted.domain_id!==domain_id||JSON.stringify(admitted.role)!==JSON.stringify(role)||admitted.photo!==photo||JSON.stringify(admitted)!==JSON.stringify(p.history.admittedResearcher))fail("INVALID_ADMISSION");
    submission={kind:"admission",raw,digest:p.digest,baseline,version};return p;
   }finally{busy=false;}
  }
  async function hash(x){const b=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(x)));return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");}
  function invalidateSubmission(){submission=null;}
  function available(){const s=submission;return enableSubmission&&s&&center&&s.version===epoch&&!attempted.has(s.digest)&&JSON.stringify(center.snapshot())===s.baseline?{kind:s.kind,digest:s.digest}:null;}
  async function submit(approvedDigest){
   if(!enableSubmission)fail("DRAFT_WRITES_DISABLED");if(busy)fail("REQUEST_IN_PROGRESS");
   const a=available(),s=submission;if(!a||a.digest!==approvedDigest)fail("PREPARE_AGAIN");
   submission=null;attempted.add(s.digest);busy=true;
   try{
    const editorial=s.kind==="editorial",result=await client.invoke(editorial?"submit":"submitAdmission",{raw:s.raw,approvedDigest:s.digest,...(editorial?{confirmedManifestDigest:s.manifestDigest}:{})});
    if(s.version!==epoch||!center||JSON.stringify(center.snapshot())!==s.baseline)fail("RECONCILIATION_REQUIRED");
    if(result.kind!==(editorial?"expanded-draft-pr-created":"ic-admission-draft-created")||result.digest!==s.digest||result.branch!==(editorial?"expanded-review/":"ic-admission/")+s.digest||!SHA.test(result.commitSha||"")||!Number.isSafeInteger(result.prNumber)||result.prNumber<1||result.requiresHumanReview!==true||(!editorial&&result.admissionEffective!==false))fail("RECONCILIATION_REQUIRED");
    return result;
   }finally{busy=false;}
  }
  return Object.freeze({load,prepare,rehearse,prepareAdmission,submit,available,invalidateSubmission,reset,current:()=>center?{sha,center}:null});
 }
 return Object.freeze({createConnectedDraft});
});
