"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const plan=require("../../../docs/03g8k1-audit-consolidation.json");
const {createBom}=require("./supply-chain.cjs"),{verifyLock}=require("./tool-lock-capture.cjs");
const root=path.resolve(__dirname,"../../.."),sha=b=>createHash("sha256").update(b).digest("hex");
const check=(v,w)=>{if(!v)throw Error("PINNED_TOOL_LOCK_BLOCKED:"+w);};
function verifyPinned({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&plan.decision==="NO_GO"&&plan.deployment==="blocked"&&plan.tools.lockCommitted&&!plan.hostedVerified&&!plan.automaticUpdate,"scope");
 const read=p=>{const f=path.join(root,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"path");return fs.readFileSync(f);};
 const raw=read("tools/rehearsal-deps/package-lock.json"),lock=JSON.parse(raw),pkg=JSON.parse(read("tools/rehearsal-deps/package.json"));
 check(raw.length===plan.tools.lockBytes&&sha(raw)===plan.tools.lockSha256&&verifyLock(lock)===plan.tools.packages,"lock");
 check(Object.keys(pkg.dependencies).length===3&&Object.entries(plan.tools.direct).every(([n,v])=>pkg.dependencies[n]===v),"manifest");
 const generated=createBom(lock,"lcm-rehearsal-tools"),stored=JSON.parse(read("docs/sbom/03g8k1-rehearsal-tools.cdx.json"));
 check(JSON.stringify(generated)===JSON.stringify(stored)&&sha(JSON.stringify(generated))===plan.tools.sbomSha256,"sbom");
 return {stage:plan.stage,packages:plan.tools.packages,lockSha256:plan.tools.lockSha256,sbomSha256:plan.tools.sbomSha256,adoptionPending:true,deployment:"blocked"};
}
module.exports={verifyPinned};
if(require.main===module)try{console.log("PINNED_TOOL_LOCK_EVIDENCE "+JSON.stringify(verifyPinned({mode:"local-test",configuredMarker:plan.stage})));}catch(e){console.error(e.message);process.exitCode=1;}
