"use strict";
// Documentary evidence ledger. This module cannot authorize or execute a deployment.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8p-institutional-readiness.json"),ready=require("../../../docs/03g7h-deployment-readiness.json"),old=require("../../../docs/03g7g3-review-candidate.json");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),check=(v,w)=>{if(!v)throw Error("INSTITUTIONAL_READINESS_BLOCKED:"+w);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function verifyReadiness({mode,configuredMarker,snapshot=p}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&same(snapshot,p),"scope");
 check(p.decision==="NO_GO"&&p.deployment==="blocked"&&p.target.productionExcluded&&!p.target.hostedChangesAuthorized&&p.hostedPrerequisitesSatisfied===0&&p.hostedChecksRun===0&&p.independentReview==="pending","decision");
 for(const k of ["selectedPublicOption","integratedRelease","reviewerConclusion","hostedAuthorization","hostedEvidence","restrictedReleaseAuthorization","result"])check(p[k]===null,"pending:"+k);
 for(const [f,h] of Object.entries(p.pins)){
  const a=path.join(root,f);check(fs.lstatSync(a).isFile()&&fs.realpathSync(a)===a,"path");const b=fs.readFileSync(a);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin:"+f);
 }
 check(same(p.canonicalPrerequisites.map(x=>({id:x.id,state:x.canonicalState})),ready.prerequisites.map(x=>({id:x.id,state:x.state})))&&ready.prerequisites.every(x=>x.state==="pending"),"prerequisites");
 check(same(p.acceptanceChecks,ready.acceptanceChecks.map(x=>({id:x.id,state:x.state})))&&p.acceptanceChecks.every(x=>x.state==="not-run"),"acceptance");
 check(same(p.phases,ready.phases.map(x=>({id:x.id,state:x.state})))&&ready.currentDecision==="NO_GO"&&!ready.target.hostedChangesAuthorized,"phases");
 check(same(p.historicalAudit,old.devAudit)&&p.historicalAudit.partial.length===2&&p.historicalAudit.unverified.length===5,"historical");
 check(p.evidence.recovery.result.restored&&p.evidence.recovery.result.sourceUnchanged&&!p.evidence.recovery.result.hostedVerified&&p.evidence.private.result.integratedTests===123&&!p.evidence.private.result.hostedVerified&&p.evidence.public.integrity.assets===95&&!p.evidence.public.integrity.licenseRedistributionApproved,"local-evidence");
 check(p.publicOptions.length===2&&p.publicOptions.every(x=>x.status==="local-reference-only")&&p.publicOptions[0].assets===79&&p.publicOptions[1].assets===95,"options");
 check(["hosted-write","prod-access","merge","deploy","invite","editorial-mutation","real-user-change","automatic-rollback"].every(x=>p.actionsExcluded.includes(x)),"exclusions");
 return {stage:p.stage,prerequisites:12,hostedSatisfied:0,hostedChecksRun:0,publicOptions:2,visualObserved:p.evidence.visual.status,decision:"NO_GO"};
}
module.exports={verifyReadiness};
if(require.main===module)console.log(JSON.stringify(verifyReadiness({mode:"local-test",configuredMarker:p.stage})));
