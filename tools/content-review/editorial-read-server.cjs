"use strict";
// Server-only candidate. No route, environment lookup, journal or execution grant.
const {createHash}=require("node:crypto");
const {verifyApproval}=require("./approval-contract.cjs");
const {repository}=require("./simulation-scope.cjs");
const sha=s=>createHash("sha256").update(s).digest("hex");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
function check(ok){if(!ok) throw Error("PREVIEW_UNAVAILABLE");}
const login="lcm_preview_login", role="lcm_preview_reader";
// Reject role drift before any proposal is queried. DDL grants still require a separate audit.
const identitySQL=`select session_user::text as login,current_user::text as role,
 current_database() as db,current_setting('transaction_read_only') as ro,
 (select count(*)=2 and bool_and(not (rolsuper or rolinherit or rolcreaterole or rolcreatedb
    or rolreplication or rolbypassrls) and rolcanlogin=(rolname=session_user))
  from pg_catalog.pg_roles where rolname in (current_user,session_user))
 and not exists(select 1 from pg_catalog.pg_roles
   where rolname not in (session_user,current_user)
   and pg_catalog.pg_has_role(session_user,oid,'MEMBER')) as restricted`;
const statement="select lcm_review_queue.approved_preview($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::text) as approved";

// Trusted deployment supplies its own DEV allowlist and CA, independently of the credential.
function devSettings(pin,credential){
 check(pin?.environment==="DEV"&&pin.repository===repository&&typeof pin.project==="string"&&
   /^[a-z]{20}$/.test(pin.project)&&typeof pin.ca==="string"&&pin.ca.includes("-----BEGIN CERTIFICATE-----")&&
   credential?.project===pin.project&&credential.user===login&&typeof credential.password==="string"&&
   credential.password.length>=24&&Object.keys(credential).sort().join(",")==="password,project,user");
 return {host:"db."+pin.project+".supabase.co",database:"postgres",port:5432,user:login,
   password:credential.password,ssl:{ca:pin.ca,rejectUnauthorized:true},max:2,
   application_name:"lcm_dev_preview",connectionTimeoutMillis:3000,idleTimeoutMillis:10000,
   statement_timeout:2500,lock_timeout:500,query_timeout:4000,idle_in_transaction_session_timeout:4000};
}

// Both sessions and the institutional HEAD must come from verified server sources.
// Only the reviewer can request the preview. Never return content or identities.
async function context(server,id,bearer){
 const actor=await server.verifySession(bearer);
 const {author,reviewer}=await server.participants(id);
 const head=await server.readHead(repository);
 const ids=[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId];
 check(ids.every(uuid)&&ids[0]!==ids[2]&&ids[1]!==ids[3]&&actor.userId===ids[2]&&
    actor.sessionId===ids[3]&&actor.aal==="aal2"&&typeof head==="string"&&/^[a-f0-9]{40}$/.test(head));
 return [...ids,id,head];
}
async function preview(server,pool,database,{id,bearer}){
 let client;
 try{
  check(uuid(id)&&typeof bearer==="string"&&bearer.length>0);
  const args=await context(server,id,bearer);
  client=await pool.connect();
  await client.query("begin read only");
  await client.query("set local role lcm_preview_reader");
  const identity=await client.query(identitySQL);
  const who=identity.rows[0];
  check(identity.rows.length===1&&who.login===login&&who.role===role&&who.db===database&&who.ro==="on"&&who.restricted===true);
  const result=await client.query(statement,args);
  const p=result.rows[0]?.approved;
  check(result.rows.length===1&&p?.id===id&&p.authorId===args[0]&&p.reviewerId===args[2]&&p.baseSha===args[5]);
  const {path,baseSha,content}=p;
  const approvedDigest=sha(JSON.stringify({path,baseSha,content}));
  verifyApproval({...p,repository,status:"approved",approvedDigest},id,approvedDigest);
  await client.query("rollback");
  client.release();client=null;
  const current=await context(server,id,bearer);
  check(current.every((value,i)=>value===args[i]));
  return Object.freeze({id,path,baseSha,version:p.review.version,contentDigest:p.review.contentDigest,
     decisionId:p.decisionId,previewOnly:true,published:false});
 }catch{throw Error("PREVIEW_UNAVAILABLE");}
 finally{if(client)client.release(true);}
}
function createDevReader(Pool,pin,credential,server){
 const options=devSettings(pin,credential);
 const pool=new Pool(options);
 pool.on("error",()=>{});
 return Object.freeze({read:request=>preview(server,pool,options.database,request),close:()=>pool.end()});
}
module.exports=Object.freeze({createDevReader,preview});
