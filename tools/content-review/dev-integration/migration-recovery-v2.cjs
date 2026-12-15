"use strict";
// Planning verification and disposable same-cluster restore only. No Supabase, remote DSN or deployment.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{spawnSync}=require("node:child_process");
const plan=require("../../../docs/03g8l-migration-recovery.json"),ready=require("../../../docs/03g7h-deployment-readiness.json"),history=require("../access-history-03g6b.json"),extended=require("../integrated-suspension/extended.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),sha=x=>createHash("sha256").update(x).digest("hex");
const check=(v,w)=>{if(!v)throw Error("MIGRATION_RECOVERY_BLOCKED:"+w);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function verifyPlan({mode,configuredMarker,candidate=plan}={}){
 check(mode==="local-test"&&configuredMarker===plan.stage&&same(candidate,plan),"scope-or-drift");
 check(plan.decision==="NO_GO"&&plan.deployment==="blocked"&&plan.result===null&&plan.institutional.authorization===null&&plan.institutional.migrationFiles===null&&plan.institutional.productionExcluded&&!plan.institutional.invitesEnabled&&!plan.institutional.editorialMutationsEnabled&&!plan.institutional.automaticRetry&&!plan.institutional.automaticRollback&&ready.currentDecision==="NO_GO"&&!ready.target.hostedChangesAuthorized,"decision");
 check(same(plan.historical,history)&&history.length===5&&!plan.baseline.reapply&&!plan.baseline.freshHostedVerification,"history");
 check(same(plan.suspend,extended.order)&&same(plan.install,[...plan.suspend].reverse()),"sequence");
 for(const [p,h] of Object.entries(plan.pins)){
  check(!p.split("/").some(x=>!x||x==="."||x==="..")&&/^[a-f0-9]{40}$/.test(h),"path");
  const f=path.join(root,p);check(fs.lstatSync(f).isFile()&&fs.realpathSync(f)===f,"file");
  const b=fs.readFileSync(f);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin:"+p);
 }
 return {stage:plan.stage,history:5,components:8,pins:Object.keys(plan.pins).length,hostedAuthorized:false,decision:"NO_GO"};
}
function ciScope(env){
 check(env.GITHUB_REPOSITORY===plan.source.repository&&env.GITHUB_REPOSITORY_ID==="1489289295"&&env.LCM_RECOVERY_CI==="yes"&&env.PGHOST==="127.0.0.1"&&env.PGDATABASE==="lcm_local_ci"&&/^[a-f0-9]{64}$/.test(env.LCM_POSTGRES_CONTAINER||""),"ci");
}
function run(options){
 verifyPlan(options);ciScope(process.env);
 const container=process.env.LCM_POSTGRES_CONTAINER,source=plan.rehearsal.source,dest=plan.rehearsal.destination;
 const docker=(args,input)=>{const r=spawnSync("docker",args,{input,env:{PATH:process.env.PATH,HOME:process.env.HOME},timeout:120000,maxBuffer:32*1024*1024});check(!r.error&&r.status===0,"docker:"+args[0]);return r.stdout;};
 const exec=(args,input)=>docker(["exec","-i",container,...args],input);
 const sql=(db,q)=>exec(["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",db,"-c",q]).toString("utf8").trim();
 check(sql("lcm_local_ci","select current_database()||':'||current_setting('server_version_num')") .startsWith("lcm_local_ci:17"),"cluster");
 check(sql("lcm_local_ci","select count(*) from pg_database where datname='lcm_local_recovery_copy'")==="0","destination-exists");
 check(sql(source,"select current_database()")==source,"source");
 // Empty ACLs yield no unnested rows; each nonempty item is expanded as a one-dimensional array.
 check(sql(source,"select count(*) from unnest('{}'::aclitem[]) as acl_item(entry) cross join lateral aclexplode(array[acl_item.entry])")==="0","empty-acl");
 check(sql(source,"select count(*) from unnest(acldefault('f',10)) as acl_item(entry) cross join lateral aclexplode(array[acl_item.entry])")==="2","default-acl");
 const catalog=String.raw`select jsonb_build_object(
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),(select coalesce(jsonb_agg(jsonb_build_array(grantor,grantee,privilege_type,is_grantable) order by grantor,grantee,privilege_type,is_grantable),'[]'::jsonb) from unnest(coalesce(nspacl,acldefault('n',nspowner))) as acl_item(entry) cross join lateral aclexplode(array[acl_item.entry]))) order by nspname) from pg_namespace where nspname in ('public','auth') or nspname like 'lcm_%'),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),c.relrowsecurity,c.relforcerowsecurity,(select coalesce(jsonb_agg(jsonb_build_array(grantor,grantee,privilege_type,is_grantable) order by grantor,grantee,privilege_type,is_grantable),'[]'::jsonb) from unnest(coalesce(c.relacl,acldefault(case when c.relkind='S' then 's'::"char" else 'r'::"char" end,c.relowner))) as acl_item(entry) cross join lateral aclexplode(array[acl_item.entry]))) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where (n.nspname in ('public','auth') or n.nspname like 'lcm_%') and c.relkind in ('r','v','S','m','p')),
 'columns',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,(select coalesce(jsonb_agg(jsonb_build_array(grantor,grantee,privilege_type,is_grantable) order by grantor,grantee,privilege_type,is_grantable),'[]'::jsonb) from unnest(coalesce(a.attacl,'{}'::aclitem[])) as acl_item(entry) cross join lateral aclexplode(array[acl_item.entry]))) order by n.nspname,c.relname,a.attnum) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where (n.nspname in ('public','auth') or n.nspname like 'lcm_%') and c.relkind in ('r','v','m','p') and a.attnum>0 and not a.attisdropped),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),(select coalesce(jsonb_agg(jsonb_build_array(grantor,grantee,privilege_type,is_grantable) order by grantor,grantee,privilege_type,is_grantable),'[]'::jsonb) from unnest(coalesce(p.proacl,acldefault('f',p.proowner))) as acl_item(entry) cross join lateral aclexplode(array[acl_item.entry]))) order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname in ('public','auth') or n.nspname like 'lcm_%') and p.prokind='f'),
 'indexes',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_indexdef(c.oid),i.indisvalid,i.indisready) order by n.nspname,c.relname) from pg_index i join pg_class c on c.oid=i.indexrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth') or n.nspname like 'lcm_%'),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname in ('public','auth') or schemaname like 'lcm_%'),
 'triggers',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by n.nspname,c.relname,t.tgname) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and (n.nspname in ('public','auth') or n.nspname like 'lcm_%'))) `;
 const state=db=>{
  const tables=JSON.parse(sql(db,"select coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname) order by n.nspname,c.relname),'[]'::jsonb) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname in ('public','auth') or n.nspname like 'lcm_%')"));
  check(tables.length>10,"tables");
  const rows=tables.map(([s,t])=>{check([s,t].every(x=>/^[a-z_][a-z0-9_]*$/.test(x)),"relation");const content=sql(db,'select coalesce(jsonb_agg(j order by j::text),\'[]\'::jsonb) from (select to_jsonb(x) j from "'+s+'"."'+t+'" x) y');return [s,t,sha(content)];});
  const acl=sql(db,"select jsonb_build_array((select count(*) from public.lcm_profiles where role='administrator' and active),has_schema_privilege('lcm_link_reader','lcm_identity_registry','USAGE'),has_schema_privilege('lcm_grant_reader','lcm_identity_registry','USAGE'),(select count(*) from public.lcm_invite_attempts))");
  check(same(JSON.parse(acl),[1,false,false,0]),"suspended-invariants");
  const cat=JSON.parse(sql(db,catalog));
  return {tables:tables.length,dataSha256:sha(JSON.stringify(rows)),catalogSha256:sha(JSON.stringify(cat)),invariantsSha256:sha(acl),catalogGroups:Object.fromEntries(Object.entries(cat).map(([k,v])=>[k,sha(JSON.stringify(v))]))};
 };
 const before=state(source);
 const started=Date.now(),dump=exec(["pg_dump","-U","postgres","-Fc","--no-password","--dbname="+source]);
 check(dump.length>5&&dump.subarray(0,5).toString()==="PGDMP","backup");
 exec(["createdb","-U","postgres","-T","template0",dest]);
 exec(["pg_restore","-U","postgres","--exit-on-error","--single-transaction","--dbname="+dest],dump);
 const after=state(dest),unchanged=state(source);
 if(!same(before,after)||!same(before,unchanged)){console.log("MIGRATION_RECOVERY_V2_COMPARISON "+JSON.stringify({sourceUnchanged:same(before,unchanged),tables:before.tables===after.tables,data:before.dataSha256===after.dataSha256,invariants:before.invariantsSha256===after.invariantsSha256,catalogGroups:Object.fromEntries(Object.keys(before.catalogGroups).map(k=>[k,before.catalogGroups[k]===after.catalogGroups[k]]))}));}
 check(same(before,after)&&same(before,unchanged),"restore-parity");
 return {stage:"03g8l1-recovery-diagnostics",tables:before.tables,dataSha256:before.dataSha256,catalogSha256:before.catalogSha256,invariantsSha256:before.invariantsSha256,backupSha256:sha(dump),backupBytes:dump.length,elapsedMs:Date.now()-started,restored:true,sourceUnchanged:true,suspendedInvariants:true,sameDisposableCluster:true,globalsRestored:false,hostedVerified:false,deployment:"blocked"};
}
module.exports={verifyPlan,ciScope,run};
if(require.main===module)try{console.log("MIGRATION_RECOVERY_V2_EVIDENCE "+JSON.stringify(run({mode:"local-test",configuredMarker:plan.stage})));}catch(e){console.error(e.message);process.exitCode=1;}
