"use strict";
// Offline custody check. Does not verify external signatures or authorize hosted changes.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const m=require("../../../docs/03g8m-review-supplement.json"),old=require("../../../docs/03g7g3-review-candidate.json"),ready=require("../../../docs/03g7h-deployment-readiness.json");
const root=fs.realpathSync(path.resolve(__dirname,"../../.."));
const check=(x,w)=>{if(!x)throw Error("REVIEW_SUPPLEMENT_BLOCKED:"+w);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const blob=p=>{check(/^[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split("/").some(x=>!x||x==="."||x===".."),"path");const f=path.join(root,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"file");const b=fs.readFileSync(f);return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");};
function verifySupplement({mode,configuredMarker,snapshot=m}={}){
 check(mode==="local-test"&&configuredMarker===m.stage&&same(snapshot,m),"scope-or-drift");
 check(m.decision==="NO_GO"&&m.deployment==="blocked"&&m.independentReview==="pending"&&m.originalProtocol.review==="pending"&&m.reviewerConclusion===null&&m.authorization===null&&m.releaseHash===null&&m.hostedPrerequisitesSatisfied===0&&m.hostedChecksRun===0,"decision");
 check(ready.currentDecision==="NO_GO"&&!ready.target.hostedChangesAuthorized&&ready.prerequisites.every(x=>x.state==="pending")&&ready.acceptanceChecks.every(x=>x.state==="not-run"),"gates");
 check(m.source.originalCandidate===old.candidate.commit&&blob(m.originalProtocol.manifest)===m.originalProtocol.blob&&m.site.main===old.site.main&&m.site.candidate===old.site.candidate&&!m.site.integrated,"historical");
 check(m.source.commits===37&&m.source.behind===0&&Object.keys(m.source.delta).length===73,"delta");
 for(const [p,h] of Object.entries(m.source.delta))check(blob(p)===h,"blob:"+p);
 check(same(m.originalProtocol.criteria,Array.from({length:12},(_,i)=>"R"+String(i+1).padStart(2,"0")))&&same(m.checks.map(x=>x.id),Array.from({length:10},(_,i)=>"R"+String(i+13).padStart(2,"0")))&&m.checks.every(x=>x.review==="not-reviewed"&&x.criterion.length>0&&x.prerequisites.every(y=>ready.prerequisites.some(z=>z.id===y))),"review-criteria");
 check(m.evidence.suspension.restoreParity==="failed"&&m.evidence.suspension.tests===123&&m.evidence.suspension.rollbackBoundaries===8&&m.evidence.recovery.run===49644567956,"recovery-history");
 return {stage:m.stage,delta:73,originalCriteria:12,supplementCriteria:10,independentReview:"pending",recoveryObserved:m.evidence.recovery.status,recoveryConclusion:m.evidence.recovery.conclusion,decision:"NO_GO"};
}
module.exports={verifySupplement};
if(require.main===module)console.log(JSON.stringify(verifySupplement({mode:"local-test",configuredMarker:m.stage})));
