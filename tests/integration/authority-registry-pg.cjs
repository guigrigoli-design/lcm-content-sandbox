"use strict";
const assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const {createRegistryReaders}=require("../../tools/content-review/authority-registry/readers.cjs");
const {createIdentityLink}=require("../../tools/content-review/dev-integration/identity-link.cjs");
const {createAuthorityContract}=require("../../tools/content-review/institutional-identity/authority.cjs");
module.exports=async function exercise(t,{db,transaction,readFile,author,reviewer,head}){
 const install=readFile("../../tools/content-review/authority-registry/install.sql"),suspend=readFile("../../tools/content-review/authority-registry/suspend.sql");
 const count=async()=> (await db.query("select count(*)::int n from lcm_identity_registry.links")).rows[0].n;
 const executor=role=>async(sql,params)=>{
  const c=await db.connect();
  try{
   await c.query("begin read only");await c.query("set local statement_timeout='5s'");
   // This is an ACL rehearsal using SET ROLE from the disposable superuser,
   // not a deployable connection manager or real login.
   await c.query("set local role "+role);
   assert.equal((await c.query("select current_user as r")).rows[0].r,role);
   return await c.query(sql,params);
  }finally{try{await c.query("rollback");}finally{c.release();}}
 };
 await t.test("03G.7F.4 installer gate and atomic rollback",async()=>{
  await assert.rejects(transaction(db,install,false),/authority destination unavailable/);
  await assert.rejects(transaction(db,install+"\nselect 1/0;"),e=>e.code==="22012");
  assert.equal((await db.query("select to_regnamespace('lcm_identity_registry') as n")).rows[0].n,null);
  assert.equal((await db.query("select count(*)::int n from pg_roles where rolname in ('lcm_registry_owner','lcm_link_reader','lcm_grant_reader')")).rows[0].n,0);
 });
 await transaction(db,install);
 const aid=randomUUID(),subject=randomUUID(),linkId=randomUUID(),grantId=randomUUID(),rev="7".repeat(40),now=Date.now();
 const namespace=["https://lcm-access-synthetic.invalid","a".repeat(64),"https://lcm-synthetic.invalid/auth/v1"];
 const addLink=(id,sub,user)=>db.query("insert into lcm_identity_registry.links(id,access_issuer,access_audience,auth_issuer,access_subject,user_id,policy_revision,valid_from,valid_until) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",[id,...namespace,sub,user,rev,now-1000,now+240000]);
 const addGrant=id=>db.query("insert into lcm_identity_registry.grants(id,authority_id,policy_revision,user_id,session_id,profile_role,domain_id,created_at,cutoff,head,role,action,page,granted_at,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'reviewer','list','received',$11,$12)",[id,aid,rev,reviewer.userId,reviewer.sessionId,reviewer.role,reviewer.domainId,reviewer.createdAt,reviewer.cutoff,head,now,now+240000]);
 const readers=createRegistryReaders({mode:"local-test",authorityId:aid,queryLinks:executor("lcm_link_reader"),queryGrants:executor("lcm_grant_reader")});
 const links=createIdentityLink({mode:"local-test",policyRevision:rev,readLinks:readers.readLinks});
 const authority=createAuthorityContract({mode:"local-test",authorityId:aid,policyRevision:rev,readAuthorization:readers.readAuthorization});
 const access={accessSubject:subject,expiresAt:now+240000};
 const scope={userId:reviewer.userId,sessionId:reviewer.sessionId,role:"reviewer",head,action:"list",page:"received",proposal:null,mandate:null};
 try{
  await t.test("03G.7F.4 isolated ACL, exact lookups and uniqueness on both sides",async()=>{
   assert.equal((await db.query("select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='lcm_identity_registry' and c.relkind='r' and c.relrowsecurity")).rows[0].n,3);
   assert.equal((await db.query("select count(*)::int n from pg_roles where rolname in ('lcm_registry_owner','lcm_link_reader','lcm_grant_reader') and not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole")).rows[0].n,3);
   for(const role of ["anon","authenticated","service_role","lcm_link_reader","lcm_grant_reader"])
    await assert.rejects(executor(role)("select * from lcm_identity_registry.links"),e=>e.code==="42501");
   await assert.rejects(executor("lcm_link_reader")("select lcm_identity_registry.read_grant(null,null,null,null,null,null,null,null,null)"),e=>e.code==="42501");
   await assert.rejects(executor("lcm_grant_reader")("select lcm_identity_registry.read_links(null,null)"),e=>e.code==="42501");
   await assert.rejects(links.evaluate(access,reviewer),/IDENTITY_LINK_UNAVAILABLE/);
   await addLink(linkId,subject,reviewer.userId);
   await assert.rejects(addLink(randomUUID(),subject,author.userId),e=>e.code==="23505");
   await assert.rejects(addLink(randomUUID(),randomUUID(),reviewer.userId),e=>e.code==="23505");
   await links.evaluate(access,reviewer);await assert.rejects(links.evaluate(access,author),/IDENTITY_LINK_UNAVAILABLE/);
   await db.query("insert into lcm_identity_registry.authorities values($1,'rehearsal-only',$2,$3,$4,null)",[aid,rev,now-1000,now+240000]);
   await assert.rejects(authority.evaluate(scope,reviewer),/AUTHORITY_UNAVAILABLE/);
   await addGrant(grantId);assert.equal((await authority.evaluate(scope,reviewer)).grant.id,grantId);
   await assert.rejects(addGrant(randomUUID()),e=>e.code==="23505");
   await assert.rejects(authority.evaluate({...scope,head:"b".repeat(40)},reviewer),/AUTHORITY_UNAVAILABLE/);
  });
  await t.test("03G.7F.4 irreversible retirement and replacement preserve history",async()=>{
   await assert.rejects(db.query("update lcm_identity_registry.links set user_id=$1 where id=$2",[author.userId,linkId]),/history immutable/);
   await assert.rejects(db.query("delete from lcm_identity_registry.links where id=$1",[linkId]),/history immutable/);
   await assert.rejects(db.query("truncate lcm_identity_registry.links"),/history immutable/);
   await db.query("update lcm_identity_registry.links set revoked_at=$1 where id=$2",[now,linkId]);
   await assert.rejects(links.evaluate(access,reviewer),/IDENTITY_LINK_UNAVAILABLE/);
   await assert.rejects(db.query("update lcm_identity_registry.links set revoked_at=null where id=$1",[linkId]),/history immutable/);
   await addLink(randomUUID(),subject,reviewer.userId);await links.evaluate(access,reviewer);assert.equal(await count(),2);
   await db.query("update lcm_identity_registry.grants set revoked_at=$1 where id=$2",[now,grantId]);
   await assert.rejects(authority.evaluate(scope,reviewer),/AUTHORITY_UNAVAILABLE/);
   const replacement=randomUUID();await addGrant(replacement);assert.equal((await authority.evaluate(scope,reviewer)).grant.id,replacement);
   await db.query("update lcm_identity_registry.authorities set revoked_at=$1 where id=$2",[now,aid]);
   await assert.rejects(authority.evaluate(scope,reviewer),/AUTHORITY_UNAVAILABLE/);
  });
  await t.test("03G.7F.4 suspension rollback and actual suspension preserve records",async()=>{
   await assert.rejects(transaction(db,suspend+"\nselect 1/0;"),e=>e.code==="22012");
   await links.evaluate(access,reviewer);
   await transaction(db,suspend);
   await assert.rejects(links.evaluate(access,reviewer),/IDENTITY_LINK_UNAVAILABLE/);
   await assert.rejects(readers.readAuthorization(scope),/REGISTRY_UNAVAILABLE/);
   assert.equal(await count(),2);
   assert.equal((await db.query("select count(*)::int n from lcm_identity_registry.grants")).rows[0].n,2);
  });
 }finally{await transaction(db,suspend);}
};
