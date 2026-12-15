"use strict";
// Preserve the pinned seven-component suite and add the registry to its
// transactions. All fixtures and restored privileges are disposable only.
const assert=require("node:assert/strict");
const historical=require("../../tools/content-review/integrated-suspension/plan.cjs");
const extended=require("../../tools/content-review/integrated-suspension/extended.cjs");
const restoreRegistry=`do $gate$ begin
 if current_database()<>'lcm_local_increment' or inet_server_port() is distinct from 5432
 or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'registry destination unavailable'; end if;
end $gate$;
set local role lcm_registry_owner;
grant usage on schema lcm_identity_registry to lcm_link_reader,lcm_grant_reader;
grant execute on function lcm_identity_registry.read_links(uuid,uuid) to lcm_link_reader;
grant execute on function lcm_identity_registry.read_grant(uuid,uuid,uuid,text,text,text,text,uuid,uuid) to lcm_grant_reader;
reset role;`;
module.exports=async function exercise(t,ctx){
 const {db,transaction}=ctx;
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGHOST,"127.0.0.1");
 assert.equal((await db.query("select current_database() as db")).rows[0].db,"lcm_local_increment");
 const [registry,...oldPieces]=extended.pieces(),oldBody=historical.suspensionBody();
 assert.equal(oldPieces.join("\n"),oldBody);
 assert.deepEqual(extended.order,["authority-registry",...historical.order]);
 const evidence=async()=>{
  const {rows}=await db.query(`select jsonb_build_object(
   'links',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]'::jsonb) from lcm_identity_registry.links x),
   'authorities',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]'::jsonb) from lcm_identity_registry.authorities x),
   'grants',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]'::jsonb) from lcm_identity_registry.grants x)) as data`);
  return rows[0].data;
 };
 const acl=async()=>{
  const {rows}=await db.query(`select r.name,
   has_schema_privilege(r.name::name,'lcm_identity_registry','USAGE') as usage,
   has_schema_privilege(r.name::name,'lcm_identity_registry','CREATE') as create,
   has_function_privilege(r.name::name,'lcm_identity_registry.read_links(uuid,uuid)','EXECUTE') as links,
   has_function_privilege(r.name::name,'lcm_identity_registry.read_grant(uuid,uuid,uuid,text,text,text,text,uuid,uuid)','EXECUTE') as grants,
   exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='lcm_identity_registry' and c.relkind='r'
   and (has_any_column_privilege(r.name::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') or has_table_privilege(r.name::name,c.oid,'DELETE,TRUNCATE,TRIGGER'))) as direct,
   pg_has_role(r.name::name,'lcm_registry_owner','MEMBER') as owner
   from unnest(array['anon','authenticated','service_role','lcm_link_reader','lcm_grant_reader',
   'lcm_preview_login','lcm_preview_reader','lcm_nomination_login','lcm_assessment_login','lcm_receipt_login','lcm_queue_login']) r(name) order by r.name`);
  return rows;
 };
 const assertAcl=(rows,active)=>{
  assert.equal(rows.length,11);
  for(const r of rows){
   assert.equal(r.direct,false,r.name);assert.equal(r.create,false,r.name);assert.equal(r.owner,false,r.name);
   assert.equal(r.links,active&&r.name==="lcm_link_reader",r.name);
   assert.equal(r.grants,active&&r.name==="lcm_grant_reader",r.name);
   assert.equal(r.usage,active&&["lcm_link_reader","lcm_grant_reader"].includes(r.name),r.name);
  }
 };
 const initial=await evidence();assert(initial.links.length&&initial.authorities.length&&initial.grants.length);
 assertAcl(await acl(),false);
 await transaction(db,restoreRegistry);
 const prior=await acl();assertAcl(prior,true);
 let rolledBack=0,committed=0;
 try{
  await t.test("03G.7G.1 registry-only interruption preserves ACL and every historical row",async()=>{
   await assert.rejects(transaction(db,registry+"\nselect 1/0;"),e=>e.code==="22012");
   assert.deepEqual(await acl(),prior);assert.deepEqual(await evidence(),initial);
  });
  // The historical suite supplies the exact seven prefixes and full body.
  // Prepend the registry step to each, without touching the pinned implementation.
  const wrapped=async(pool,body,marker=true)=>{
   if(!body.startsWith(oldPieces[0]))return transaction(pool,body,marker);
   try{
    const result=await transaction(pool,registry+"\n"+body,marker);
    assert.equal(body,oldBody,"only complete joint suspension may commit");
    committed++;
    assertAcl(await acl(),false);assert.deepEqual(await evidence(),initial);
    return result;
   }catch(e){
    if(e.code==="22012")rolledBack++;
    assert.deepEqual(await acl(),prior);
    assert.deepEqual(await evidence(),initial);
    throw e;
   }
  };
  await t.test("03G.7G.1 eight-component suspension and historical regression suite",async group=>{
   await require("./integrated-suspension-pg.cjs")(group,{...ctx,transaction:wrapped});
  });
  await t.test("03G.7G.1 all eight interruption boundaries and joint commit verified",async()=>{
   assert.equal(rolledBack,7);assert.equal(committed,1);
   assertAcl(await acl(),false);assert.deepEqual(await evidence(),initial);
   console.log("EIGHT_COMPONENT_SUSPENSION_OK: eight rollback boundaries, one joint commit, registry and historical records preserved");
  });
 }finally{
  // Do not leave the restored registry privileges active on any test failure.
  await transaction(db,registry);
 }
};
