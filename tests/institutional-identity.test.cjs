"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createIdentityContract}=require("../tools/content-review/institutional-identity/contract.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const now=1800000000000;
function fixture(){
 const token={userId:id(1),sessionId:id(2),aal:"aal2",expiresAt:now+60000,role:"administrator"};
 const row={userId:id(1),sessionId:id(2),role:"researcher",domainId:2,active:true,aal:"aal2",
  createdAt:now-120000,refreshedAt:now-1000,cutoff:now-240000,notAfter:null,sessionCount:1,
  deleted:false,anonymous:false,bannedUntil:null};
 const cfg={mode:"local-test",policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},now:()=>now,
  verifyToken:async b=>{if(b!=="synthetic")throw Error("invalid token");return token;},
  readCurrent:async key=>{assert.deepEqual(key,{userId:token.userId,sessionId:token.sessionId});return row;}};
 return {token,row,cfg,contract:createIdentityContract(cfg)};
}
test("03G.6R database profile prevails and eligibility is not authorization",async()=>{
 const {contract,row}=fixture();
 for(const [role,eligible] of [["researcher","reviewer"],["coordinator","reviewer"],["administrator","author"]]){
  row.role=role;
  const x=await contract.resolve("synthetic");
  assert.equal(x.role,role);assert.deepEqual(x.eligibleFor,[eligible]);
  assert.equal(x.authorization,"not_evaluated");
  assert(Object.isFrozen(x)&&Object.isFrozen(x.eligibleFor));
  assert(!x.eligibleFor.some(k=>["manager","issuer","executor","reconciler"].includes(k)));
 }
});
test("03G.6R rejects invalid token, mismatched identities and missing MFA",async()=>{
 for(const [target,field,value] of [["token","aal","aal1"],["token","expiresAt",now],["row","aal","aal1"],["row","userId",id(3)],["row","sessionId",id(4)]]){
  const f=fixture();f[target][field]=value;
  await assert.rejects(f.contract.resolve("synthetic"),/IDENTITY_UNAVAILABLE/);
 }
 await assert.rejects(fixture().contract.resolve("unverified"),/IDENTITY_UNAVAILABLE/);
});
test("03G.6R rejects inactive, deleted, anonymous, banned or invalid profiles",async()=>{
 for(const [field,value] of [["active",false],["deleted",true],["anonymous",true],["bannedUntil",now+1],["role","issuer"],["domainId",4],["active",undefined]]){
  const f=fixture();f.row[field]=value;await assert.rejects(f.contract.resolve("synthetic"),/IDENTITY_UNAVAILABLE/);
 }
 const f=fixture();f.row.role="coordinator";f.row.domainId=null;
 await assert.rejects(f.contract.resolve("synthetic"),/IDENTITY_UNAVAILABLE/);
});
test("03G.6R cutoff, idle, expiry, age and concurrent sessions fail closed",async()=>{
 for(const [field,value] of [["cutoff",now-120000],["cutoff",undefined],["createdAt",now+1],["createdAt",now-3600000],["refreshedAt",now-600000],["refreshedAt",now+1],["notAfter",now],["sessionCount",2],["sessionCount",0],["sessionCount",undefined]]){
  const f=fixture();f.row[field]=value;await assert.rejects(f.contract.resolve("synthetic"),/IDENTITY_UNAVAILABLE/);
 }
 const f=fixture();f.row.cutoff=null;f.row.refreshedAt=null;
 assert.equal((await f.contract.resolve("synthetic")).role,"researcher");
});
test("03G.6R revalidation blocks profile, domain, cutoff and session changes",async()=>{
 for(const [field,value] of [["role","coordinator"],["domainId",3],["cutoff",now-200000],["createdAt",now-130000]]){
  const f=fixture(),prior=await f.contract.resolve("synthetic");f.row[field]=value;
  await assert.rejects(f.contract.revalidate("synthetic",prior),/IDENTITY_UNAVAILABLE/);
 }
 const f=fixture(),prior=await f.contract.resolve("synthetic");f.token.sessionId=f.row.sessionId=id(8);
 await assert.rejects(f.contract.revalidate("synthetic",prior),/IDENTITY_UNAVAILABLE/);
});
test("03G.6R missing adapters or non-local mode cannot activate candidate",async()=>{
 const {cfg}=fixture();
 for(const c of [{...cfg,mode:"production"},{...cfg,readCurrent:null},{...cfg,policy:{maxAgeSeconds:10,idleSeconds:1,singleSession:false}}]){
  assert.throws(()=>createIdentityContract(c),/IDENTITY_UNAVAILABLE/);
 }
 const x=createIdentityContract({...cfg,readCurrent:async()=>{throw Error("private details");}});
 await assert.rejects(x.resolve("synthetic"),/^Error: IDENTITY_UNAVAILABLE$/);
});
