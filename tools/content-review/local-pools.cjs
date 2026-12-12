"use strict";
// Local-only candidate. Inject the pg Pool constructor; no default driver or network.
const ROLES=Object.freeze({authorizer:"lcm_content_authorizer",writer:"lcm_journal_writer",reader:"lcm_journal_reader",decider:"lcm_journal_decider"});
const keys=Object.keys(ROLES), login=k=>"lcm_login_"+k;
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const fail=()=>Error("DATABASE_OPERATION_UNCONFIRMED");
function createLocalPools({Pool,host,port,database,credentials,limits}){
 if(typeof Pool!=="function"||host!=="127.0.0.1"||!Number.isInteger(port)||port<1||port>65535||typeof database!=="string"||!/^lcm_local_[a-z0-9_]{1,32}$/.test(database))throw Error("Explicit local database required");
 if(!exact(credentials,keys)||!keys.every(k=>exact(credentials[k],["user","password"])&&credentials[k].user===login(k)&&typeof credentials[k].password==="string"&&credentials[k].password.length>=16&&credentials[k].password.length<=1024)||new Set(keys.map(k=>credentials[k].password)).size!==keys.length)throw Error("Separate local login credentials required");
 const bounds={max:[1,8],connectionTimeoutMillis:[100,10000],idleTimeoutMillis:[1000,60000],statementTimeoutMs:[100,30000],lockTimeoutMs:[50,10000],queryTimeoutMs:[200,35000]};
 if(!exact(limits,Object.keys(bounds))||!Object.entries(bounds).every(([k,[a,b]])=>Number.isInteger(limits[k])&&limits[k]>=a&&limits[k]<=b)||limits.lockTimeoutMs>=limits.statementTimeoutMs||limits.queryTimeoutMs<=limits.statementTimeoutMs)throw Error("Invalid database limits");
 const pools={};let closed=false;
 try{
  for(const k of keys){
   const p=new Pool({host,port,database,user:credentials[k].user,password:credentials[k].password,ssl:false,max:limits.max,connectionTimeoutMillis:limits.connectionTimeoutMillis,idleTimeoutMillis:limits.idleTimeoutMillis,statement_timeout:limits.statementTimeoutMs,lock_timeout:limits.lockTimeoutMs,query_timeout:limits.queryTimeoutMs,idle_in_transaction_session_timeout:limits.statementTimeoutMs,application_name:"lcm_local_"+k});
   pools[k]=p;
   if(typeof p.on!=="function"||typeof p.connect!=="function"||typeof p.end!=="function")throw fail();
   p.on("error",()=>{}); // pg discards failed idle clients; avoid leaking upstream details.
  }
 }catch{for(const p of Object.values(pools))if(typeof p.end==="function")void Promise.resolve().then(()=>p.end()).catch(()=>{});throw fail();}
 function bind(k){return async(sql,params)=>{
  if(closed||typeof sql!=="string"||!/^select\s/i.test(sql)||sql.includes(";")||!Array.isArray(params))throw fail();
  let client,discard=true;
  try{
   client=await pools[k].connect();
   await client.query("BEGIN");
   await client.query("SET LOCAL ROLE "+ROLES[k]); // constant server-side identifier
   const identity=await client.query("select session_user::text as login, current_user::text as role, current_database() as db");
   if(identity.rows?.length!==1||identity.rows[0].login!==login(k)||identity.rows[0].role!==ROLES[k]||identity.rows[0].db!==database)throw fail();
   await client.query("select set_config('statement_timeout',$1,true),set_config('lock_timeout',$2,true),set_config('idle_in_transaction_session_timeout',$1,true)",[String(limits.statementTimeoutMs),String(limits.lockTimeoutMs)]);
   const result=await client.query(sql,params);
   await client.query("COMMIT");discard=false;return result;
  }catch{throw fail();} // No retry: commit outcome may be unknown.
  finally{if(client)client.release(discard);}
 };}
 let closing;
 return Object.freeze({authorizationQuery:bind("authorizer"),writerQuery:bind("writer"),readerQuery:bind("reader"),deciderQuery:bind("decider"),close:()=>{if(closing)return closing;closed=true;closing=Promise.allSettled(keys.map(k=>Promise.resolve().then(()=>pools[k].end()))).then(results=>{if(results.some(r=>r.status==="rejected"))throw fail();});return closing;}});
}
module.exports={createLocalPools};
