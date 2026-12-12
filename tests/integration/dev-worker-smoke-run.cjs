"use strict";
// Runs against an already-started loopback-only synthetic Wrangler process.
const assert=require("node:assert/strict"),{generateKeyPairSync,sign}=require("node:crypto"),{setTimeout:delay}=require("node:timers/promises");
const endpoint="http://127.0.0.1:18765",teamOrigin="https://synthetic.cloudflareaccess.com",authOrigin="https://myfgimscxvczmkhxunij.supabase.co",user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"synthetic-key",alg:"RS256",use:"sig"};
const enc=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
const head=enc({alg:"RS256",kid:jwk.kid})+"."+enc({iss:teamOrigin,aud:["a".repeat(64)],type:"app",sub:"synthetic-user",email:"fixture@example.invalid",iat:900,nbf:900,exp:1100});
const assertion=head+"."+sign("RSA-SHA256",Buffer.from(head),privateKey).toString("base64url"),bearer=enc({alg:"ES256"})+"."+enc({iss:authOrigin+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:user,session_id:session,iat:900,exp:1100})+".c2ln";
async function run(){
 let ready=false;for(let i=0;i<60;i++){try{const r=await fetch(endpoint,{signal:AbortSignal.timeout(1000)});if(r.status===200&&await r.text()==="READY"){ready=true;break;}}catch{}await delay(1000);}
 assert(ready,"LOCAL_WORKER_NOT_READY");
 const call=async denyAt=>{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jwk,assertion,bearer,denyAt}),signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);return r.json();};
 const jwks=teamOrigin+"/cdn-cgi/access/certs",auth=authOrigin+"/auth/v1/user",rpc=authOrigin+"/rest/v1/rpc/lcm_admin_session_valid";
 const ok=await call();assert.deepEqual(ok,{status:200,diagnostics:[],calls:[jwks,auth,rpc,auth,rpc],snapshotOk:true});
 for(const [denyAt,code,calls] of [[jwks,"ACCESS_JWKS_HTTP",[jwks]],[auth,"SUPABASE_AUTH_USER",[jwks,auth]],[rpc,"SUPABASE_ADMIN_RPC",[jwks,auth,rpc]]]){
  const r=await call(denyAt);assert.equal(r.status,403);assert.equal(r.snapshotOk,false);assert.deepEqual(r.calls,calls);assert.equal(r.diagnostics[0],code);
 }
 console.log("PASS | WORKERD_RUNTIME_SMOKE");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
