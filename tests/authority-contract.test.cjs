"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {registry,authorityId,policyRevision}=require("./integration/authority-fixture.cjs");
const {createAuthorityContract,createAuthorizedReviewService}=require("../tools/content-review/institutional-identity/authority.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const stamp=1800000000000;
function fixture(){
 let time=stamp;
 const now=()=>time,r=registry(now);
 const actor={userId:id(1),sessionId:id(2),role:"researcher",domainId:2,aal:"aal2",createdAt:stamp-10000,cutoff:null,eligibleFor:["reviewer"],authorization:"not_evaluated"};
 const scope={userId:actor.userId,sessionId:actor.sessionId,role:"reviewer",head:"a".repeat(40),action:"write",page:"received",proposal:id(3),mandate:id(4)};
 const evaluate=()=>r.contract.evaluate(scope,actor);
 return {...r,actor,scope,evaluate,now,advance:n=>{time+=n;}};
}
const deny=p=>assert.rejects(p,/^Error: AUTHORITY_UNAVAILABLE$/);
test("03G.7C no grant by default, exact preexisting grant and minimal projection",async()=>{
 const f=fixture();await deny(f.evaluate());const g=f.seed(f.actor,f.scope);
 const x=await f.evaluate();
 assert.deepEqual(x.grant,{...f.scope,id:g.id,active:true,grantedAt:g.grantedAt,expiresAt:g.expiresAt});
 assert(Object.isFrozen(x)&&Object.isFrozen(x.grant));
 assert.equal((await f.evaluate()).evidence,x.evidence);
 assert.equal(f.lookups(),3);
 f.seed(f.actor,f.scope);await deny(f.evaluate());
});
test("03G.7C grant cannot cross command, proposal, mandate, revision or session",async()=>{
 const f=fixture();f.seed(f.actor,f.scope);
 for(const [k,v] of [["action","save"],["proposal",id(10)],["mandate",id(11)],["head","b".repeat(40)],["sessionId",id(12)],["userId",id(13)],["page","history"]]){
  const s={...f.scope,[k]:v};await deny(f.contract.evaluate(s,{...f.actor,...(["sessionId","userId"].includes(k)?{[k]:v}:{})}));
 }
 await deny(f.contract.evaluate({...f.scope,extra:true},f.actor));
});
test("03G.7C live profile, domain, session creation and cutoff bind the grant",async()=>{
 const f=fixture();f.seed(f.actor,f.scope);
 for(const [k,v] of [["role","coordinator"],["domainId",3],["createdAt",stamp-20000],["cutoff",stamp-30000],["aal","aal1"],["authorization","granted"],["eligibleFor",["reviewer","issuer"]]])
  await deny(f.contract.evaluate(f.scope,{...f.actor,[k]:v}));
 await f.evaluate();
});
test("03G.7C only author list and scoped reviewer commands; undefined competencies blocked",async()=>{
 const f=fixture(),a={...f.actor,role:"administrator",domainId:null,eligibleFor:["author"]};
 const s={...f.scope,role:"author",action:"list",page:"mine",proposal:null,mandate:null};
 f.seed(a,s);await f.contract.evaluate(s,a);
 await deny(f.contract.evaluate({...s,action:"write"},a));
 for(const role of ["issuer","manager","executor","reconciler"]){
  const x={...a,eligibleFor:[role]},y={...s,role};f.seed(x,y);await deny(f.contract.evaluate(y,x));
 }
 const r={...f.scope,action:"list",proposal:null,mandate:null};f.seed(f.actor,r);await f.contract.evaluate(r,f.actor);
});
test("03G.7C revoked, expired, future, excessive and mismatched grant or authority denied",async()=>{
 for(const [which,k,v] of [["g","revokedAt",stamp],["g","expiresAt",stamp],["g","grantedAt",stamp+1],["g","grantedAt",stamp-2000],
  ["g","expiresAt",stamp+300001],["g","authorityId",id(9)],["g","policyRevision","b".repeat(40)],["g","extra",true],
  ["a","active",false],["a","revokedAt",stamp],["a","validUntil",stamp],["a","validFrom",stamp+1],["a","kind","institutional"],["a","policyRevision","b".repeat(40)]]){
  const f=fixture(),g=f.seed(f.actor,f.scope);(which==="g"?g:f.authority)[k]=v;await deny(f.evaluate());
 }
 const f=fixture();f.seed(f.actor,f.scope);f.advance(240000);await deny(f.evaluate());
});
test("03G.7C failed source, unsupported mode and self-authority fail closed",async()=>{
 const f=fixture(),base={mode:"local-test",authorityId,policyRevision,now:f.now,readAuthorization:async()=>{throw Error("private source");}};
 await deny(createAuthorityContract(base).evaluate(f.scope,f.actor));
 for(const opts of [{mode:"production"},{authorityId:null},{policyRevision:"unversioned"},{readAuthorization:null}])assert.throws(()=>createAuthorityContract({...base,...opts}),/AUTHORITY_UNAVAILABLE/);
 const a={...f.actor,userId:authorityId},s={...f.scope,userId:authorityId};f.seed(a,s);await deny(f.contract.evaluate(s,a));
 assert.throws(()=>createAuthorizedReviewService({mode:"production"}),/AUTHORITY_UNAVAILABLE/);
});
