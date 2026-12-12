"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createLocalRuntime}=require("../tools/content-review/local-runtime.cjs");
const now=1760000000000,origin="http://127.0.0.1:8080",user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
function token(aal="aal2"){return enc({alg:"ES256"})+"."+enc({iss:"https://synthetic.supabase.co/auth/v1",aud:"authenticated",role:"authenticated",aal,is_anonymous:false,sub:user,session_id:session,iat:now/1000-10,exp:now/1000+100})+".c2ln";}
function request(path="/api/admin/reconcile",body={digest:"a".repeat(64)},bearer=token()){
 return new Request(origin+path,{method:"POST",headers:{origin,authorization:"Bearer "+bearer,"content-type":"application/json"},body:JSON.stringify(body)});
}
function setup(options={}){
 const dbCalls=[],authCalls=[],gitCalls=[],ended=[];let authorization=true;
 class Pool{
  constructor(c){this.c=c;}
  on(){}
  async connect(){const login=this.c.user,db=this.c.database;let role;
   return {query:async(sql,params)=>{dbCalls.push({login,sql,params});
    if(sql.startsWith("SET LOCAL ROLE "))role=sql.slice(15);
    if(sql.startsWith("select session_user"))return {rows:[{login,role,db}]};
    if(sql.includes("check_session"))return {rows:[{ok:authorization}]};
    if(sql.startsWith("select r.digest"))return {rows:[]};
    return {rows:[{ok:true}]};
   },release(){}};
  }
  async end(){ended.push(this.c.user);}
 }
 const config={origin,clock:()=>now,httpLimits:{bodyTimeoutMs:1000,maxConcurrent:2},database:{Pool,host:"127.0.0.1",port:5432,database:"lcm_local_test",credentials:Object.fromEntries(["authorizer","writer","reader","decider"].map(k=>[k,{user:"lcm_login_"+k,password:"synthetic-password-"+k}])),limits:{max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:10000,statementTimeoutMs:3000,lockTimeoutMs:1000,queryTimeoutMs:5000}},
 authFixture:async(url,opt)=>{authCalls.push(url);if(options.wait)await options.wait;return new Response(JSON.stringify({id:user,is_anonymous:false}));},
 githubFixture:async(url,opt)=>{gitCalls.push({url,method:opt.method});assert.equal(url,"https://api.github.com/app/installations/7/access_tokens");const {permissions}=JSON.parse(opt.body);assert.equal(permissions.contents,"read");return new Response(JSON.stringify({token:"ghs_synthetic_local",expires_at:new Date(now+3600000).toISOString(),permissions,repositories:[{id:1489289295,full_name:"guigrigoli-design/lcm-content-sandbox"}]}),{status:201});}};
 return {config,dbCalls,authCalls,gitCalls,ended,revoke:()=>{authorization=false;}};
}
test("HTTP to Auth, authorization and read journal are composed with distinct pools",async()=>{
 const s=setup(),runtime=await createLocalRuntime(s.config);
 try{const r=await runtime.handle(request());assert.equal(r.status,200);const out=await r.json();assert.equal(out.data.status,"UNCONFIRMED");assert.equal(out.data.mayRetry,false);
 assert.ok(s.authCalls.length>=3);assert.equal(s.gitCalls.length,1);
 assert.ok(s.dbCalls.some(x=>x.login==="lcm_login_authorizer"&&x.sql.includes("check_session")));
 assert.ok(s.dbCalls.some(x=>x.login==="lcm_login_reader"&&x.sql.startsWith("select r.digest")));
 assert.ok(s.dbCalls.every(x=>!["lcm_login_writer","lcm_login_decider"].includes(x.login)));
 assert.ok(!JSON.stringify(out).includes("ghs_synthetic_local"));
 s.revoke();assert.equal((await runtime.handle(request())).status,403);assert.equal(s.gitCalls.length,1);
 }finally{await runtime.close();}
});
test("AAL1 and both submission routes are denied without database or transport",async()=>{
 const s=setup(),runtime=await createLocalRuntime(s.config);
 try{assert.equal((await runtime.handle(request(undefined,undefined,token("aal1")))).status,403);
 for(const p of ["/api/admin/submit","/api/admin/admission/submit"])assert.equal((await runtime.handle(request(p,{}))).status,403);
 assert.equal(s.dbCalls.length+s.authCalls.length+s.gitCalls.length,0);
 }finally{await runtime.close();}
});
test("reject hosted origin, external credentials and direct fetch transport",async()=>{
 for(const extra of [{origin:"https://hosted.example.invalid"},{enableDraftWrites:true},{readApp:{}},{authFixture:globalThis.fetch}]){
  const s=setup();await assert.rejects(createLocalRuntime({...s.config,...extra}));assert.equal(s.ended.length,0);
 }
});
test("close refuses new operations and drains active requests before closing pools",async()=>{
 let release;const wait=new Promise(r=>release=r),s=setup({wait}),runtime=await createLocalRuntime(s.config);
 const active=runtime.handle(request()),closing=runtime.close();
 assert.equal((await runtime.handle(request())).status,503);assert.equal(s.ended.length,0);
 release();assert.equal((await active).status,200);await closing;await runtime.close();assert.equal(s.ended.length,4);
});
