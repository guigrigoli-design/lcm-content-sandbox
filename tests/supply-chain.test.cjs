"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),path=require("node:path");
const {scope,verifyLock,createBom,summarizeAudit}=require("../tools/content-review/dev-integration/supply-chain.cjs"),p=require("../docs/03g8k-supply-chain.json");
test("03G.8K pinned private lock matches CycloneDX inventory and licenses",()=>{assert.equal(verifyLock(path.resolve(__dirname,".."),p.locks.runtime).packages,14);});
test("03G.8K SBOM rejects missing integrity, non-registry resolution and missing license",()=>{
 const base={version:"1.0.0",resolved:"https://registry.npmjs.org/x/-/x-1.0.0.tgz",integrity:"sha512-"+Buffer.alloc(64).toString("base64"),license:"MIT"};
 for(const patch of [{integrity:"sha1-bad"},{resolved:"https://example.invalid/x"},{license:null}])assert.throws(()=>createBom({lockfileVersion:3,packages:{"":{},"node_modules/x":{...base,...patch}}},"fixture"),/SUPPLY_CHAIN_BLOCKED/);
});
test("03G.8K audit distinguishes high findings, clean response and unavailable registry",()=>{
 const a={auditReportVersion:2,metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:1,critical:0,total:1}},vulnerabilities:{x:{severity:"high",isDirect:true,fixAvailable:false,via:[{source:1}]}}};
 assert.equal(summarizeAudit(a,1).securityGate,"blocked-high-critical");
 assert.equal(summarizeAudit({...a,metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0,total:0}},vulnerabilities:{}},0).securityGate,"no-known-npm-findings");
 assert.throws(()=>summarizeAudit({error:{code:"E503"}},1),/audit-unavailable/);
});
test("03G.8K rejects production mode and incorrect marker",()=>{assert.throws(()=>scope({mode:"production",configuredMarker:p.stage}),/scope/);assert.throws(()=>scope({mode:"local-test",configuredMarker:"wrong"}),/scope/);});
