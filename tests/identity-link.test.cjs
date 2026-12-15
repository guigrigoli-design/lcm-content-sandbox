"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createIdentityLink,bindIdentity}=require("../tools/content-review/dev-integration/identity-link.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),stamp=1800000000000;
function fixture(){
 const actor={userId:id(1),sessionId:id(2),role:"researcher",domainId:1,aal:"aal2",createdAt:stamp-1000,cutoff:null,eligibleFor:["reviewer"],authorization:"not_evaluated"};
 const access={accessSubject:id(30),expiresAt:stamp+60000};
 const row={accessIssuer:"https://lcm-access-synthetic.invalid",accessAudience:"a".repeat(64),authIssuer:"https://lcm-synthetic.invalid/auth/v1",accessSubject:access.accessSubject,userId:actor.userId,id:id(90),policyRevision:"7".repeat(40),revokedAt:null,validFrom:stamp-10000,validUntil:stamp+120000};
 let rows=[row],now=stamp;
 const options={mode:"local-test",policyRevision:row.policyRevision,now:()=>now,readLinks:async q=>rows.filter(r=>r.accessSubject===q.accessSubject||r.userId===q.userId)};
 const link=createIdentityLink(options),bind=()=>bindIdentity({mode:"local-test",identity:{resolve:async()=>actor},verifyAccess:async()=>access,link,accessToken:"access",bearer:"supabase"});
 return {actor,access,row,link,options,bind,setRows:r=>{rows=r;},advance:n=>{now+=n;}};
}
const deny=p=>assert.rejects(p,/^Error: IDENTITY_LINK_UNAVAILABLE$/);
test("03G.7F.3 only one explicit link may match either independently verified identity",async()=>{
 const f=fixture();await f.link.evaluate(f.access,f.actor);
 await deny(f.link.evaluate({...f.access,accessSubject:id(31)},f.actor));
 await deny(f.link.evaluate(f.access,{...f.actor,userId:id(3)}));
 f.setRows([]);await deny(f.link.evaluate(f.access,f.actor));
 f.setRows([f.row,{...f.row,id:id(91),userId:id(3)}]);await deny(f.link.evaluate(f.access,f.actor));
 f.setRows([f.row,{...f.row,id:id(92),accessSubject:id(31)}]);await deny(f.link.evaluate(f.access,f.actor));
});
test("03G.7F.3 revocation, expiration, namespace and policy fail closed",async()=>{
 for(const patch of [{revokedAt:stamp},{validFrom:stamp+1},{validUntil:stamp},{policyRevision:"b".repeat(40)},{authIssuer:"https://other.invalid"},{accessAudience:"b".repeat(64)},{extra:true}]){
  const f=fixture();Object.assign(f.row,patch);await deny(f.link.evaluate(f.access,f.actor));
 }
 const f=fixture();f.advance(60000);await deny(f.link.evaluate(f.access,f.actor));
 await deny(createIdentityLink({...f.options,readLinks:async()=>{throw Error("PRIVATE");}}).evaluate(f.access,f.actor));
 assert.throws(()=>createIdentityLink({...f.options,mode:"production"}),/IDENTITY_LINK_UNAVAILABLE/);
});
test("03G.7F.3 request-local evidence prevents reassignment or session changes mid-command",async()=>{
 const f=fixture(),bound=f.bind();assert.deepEqual(await bound.resolve("supabase"),f.actor);
 await deny(bound.resolve("other"));
 f.row.id=id(99);await deny(bound.resolve("supabase"));
 // A newly admitted request may see a new, explicitly issued record.
 const next=f.bind();await next.resolve("supabase");f.actor.sessionId=id(9);await deny(next.resolve("supabase"));
});
test("03G.7F.3 rechecks both verifiers and link before returning identity",async()=>{
 const f=fixture();let reads=0;
 const b=bindIdentity({mode:"local-test",identity:{resolve:async()=>f.actor},verifyAccess:async()=>{if(++reads===2)f.row.revokedAt=stamp;return f.access;},link:f.link,accessToken:"access",bearer:"supabase"});
 await deny(b.resolve("supabase"));
});
