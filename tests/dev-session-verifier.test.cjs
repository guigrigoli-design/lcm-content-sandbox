"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createDevSessionVerifier}=require("../tools/content-review/dev-session-verifier.cjs");
const origin="https://myfgimscxvczmkhxunij.supabase.co",user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222",now=()=>1000;
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const token=(c={})=>enc({alg:"ES256"})+"."+enc({iss:origin+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:user,session_id:session,iat:900,exp:1100,...c})+".c2ln";
function setup(response=()=>new Response("true"),overrides={}){
 const calls=[];
 const config={mode:"development",origin,publishableKey:"sb_publishable_synthetic",now,request:async(url,opt)=>{calls.push({url,opt});if(url===origin+"/auth/v1/user")return new Response(JSON.stringify({id:user,is_anonymous:false}));return response();},...overrides};
 return {verify:createDevSessionVerifier(config),calls,config};
}
test("DEV auth checks live RPC using exact validated bearer and no elevated key",async()=>{
 const {verify,calls}=setup(),t=token();const a=await verify(t);
 assert.deepEqual(a,{userId:user,sessionId:session,role:"administrator",aal:"aal2",active:true,sessionValid:true});
 assert.deepEqual(calls.map(c=>[c.url,c.opt.method]),[[origin+"/auth/v1/user","GET"],[origin+"/rest/v1/rpc/lcm_admin_session_valid","POST"]]);
 for(const c of calls){assert.equal(c.opt.headers.Authorization,"Bearer "+t);assert.equal(c.opt.headers.apikey,"sb_publishable_synthetic");assert.equal(c.opt.redirect,"manual");assert.equal(c.opt.cache,"no-store");}
 assert.equal(calls[1].opt.body,"{}");
});
test("reject PROD issuer, low AAL, anonymous and expired before network",async()=>{
 const {verify,calls}=setup();for(const t of [token({iss:"https://fskzxgkvblyltxkkjmqs.supabase.co/auth/v1"}),token({aal:"aal1"}),token({is_anonymous:true}),token({exp:1000})])await assert.rejects(verify(t),/^Error: FORBIDDEN$/);assert.equal(calls.length,0);
});
test("RPC denial, malformed or oversized data and HTTP error fail closed",async()=>{
 for(const r of [()=>new Response("false"),()=>new Response('"true"'),()=>new Response('{"ok":true}'),()=>new Response("true"+" ".repeat(65)),()=>new Response("true",{status:403}),()=>{throw Error("untrusted detail");}]){const {verify}=setup(r);await assert.rejects(verify(token()),/^Error: FORBIDDEN$/);}
});
test("authorization is live each time, no cache",async()=>{
 let active=true;const {verify,calls}=setup(()=>new Response(JSON.stringify(active)));await verify(token());active=false;await assert.rejects(verify(token()),/^Error: FORBIDDEN$/);assert.equal(calls.length,4);
});
test("Auth rejection never calls RPC",async()=>{
 const calls=[];const {verify}=setup(undefined,{request:async(url)=>{calls.push(url);return new Response("{}",{status:401});}});await assert.rejects(verify(token()),/^Error: FORBIDDEN$/);assert.deepEqual(calls,[origin+"/auth/v1/user"]);
});
test("deny non DEV and elevated credential configuration",()=>{
 const {config}=setup();for(const patch of [{mode:"production-candidate"},{origin:"https://fskzxgkvblyltxkkjmqs.supabase.co"},{publishableKey:"sb_secret_synthetic"},{serviceRoleKey:"synthetic"}])assert.throws(()=>createDevSessionVerifier({...config,...patch}),/DEV_AUTH_CONFIG_REQUIRED/);
});
test("concurrent calls keep independent bearers",async()=>{
 const calls=[];const a=token(),b=token({iat:901});const {verify}=setup(undefined,{request:async(url,opt)=>{calls.push({url,bearer:opt.headers.Authorization});if(url.endsWith("/user"))return new Response(JSON.stringify({id:user,is_anonymous:false}));return new Response("true");}});
 await Promise.all([verify(a),verify(b)]);for(const t of [a,b])assert.deepEqual(calls.filter(c=>c.bearer==="Bearer "+t).map(c=>c.url),[origin+"/auth/v1/user",origin+"/rest/v1/rpc/lcm_admin_session_valid"]);
});

test("manual redirects never authorize Auth or RPC and no bearer is sent to Location",async()=>{
 for(const status of [301,302,303,307,308])for(const at of ["user","rpc"]){
  const calls=[];const {verify}=setup(undefined,{request:async(url,opt)=>{calls.push(url);assert.equal(opt.redirect,"manual");const isUser=url.endsWith("/user");if((at==="user")===isUser)return new Response(null,{status,headers:{Location:"https://example.invalid/redirect"}});return new Response(JSON.stringify({id:user,is_anonymous:false}));}});
  await assert.rejects(verify(token()),/^Error: FORBIDDEN$/);assert.deepEqual(calls,at==="user"?[origin+"/auth/v1/user"]:[origin+"/auth/v1/user",origin+"/rest/v1/rpc/lcm_admin_session_valid"]);
 }
});
