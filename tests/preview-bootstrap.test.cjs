"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createPreviewBootstrap}=require("../tools/content-review/preview-bootstrap.cjs");
const {createJournalConnector}=require("../tools/content-review/windows-journal-bootstrap.cjs");
const factor="11111111-1111-4111-8111-111111111111";
const api="https://api.github.com/repos/guigrigoli-design/lcm-content-sandbox";
function setup({fail=false,closeFail=false}={}){
 let opts,reads=0,signouts=0;const calls=[];
 const deps={publicKey:"sb_publishable_synthetic",readCredentials:async()=>({email:"synthetic@example.invalid",password:"fake"}),readTotp:async()=>{reads++;return "123456";},
 fetchImpl:async(url,opt)=>{calls.push({url,opt});return new Response("{}");},
 createClient:(url,key,o)=>{opts=o;assert.equal(url,"http://127.0.0.1:54321");return {auth:{
 signInWithPassword:async()=>({data:{session:{}}}),mfa:{listFactors:async()=>({data:{totp:[{id:factor,status:"verified"}]}}),challengeAndVerify:async()=>fail?{error:{}}:{data:{access_token:"synthetic.jwt.value"}}},
 signOut:async({scope})=>{assert.equal(scope,"local");signouts++;return closeFail?{error:{}}:{error:null};}
 }};}};
 return {deps,b:createPreviewBootstrap(deps),calls,opts:()=>opts,reads:()=>reads,signouts:()=>signouts};
}
test("preview bootstrap is single-use, obtains MFA, disables writes and closes local session",async()=>{
 const f=setup();assert.equal(f.b.config.enableDraftWrites,false);assert.equal(f.b.config.connect,undefined);assert.equal(f.b.config.loadAppKey,undefined);
 assert.equal(await f.b.getBearer(),"synthetic.jwt.value");assert.equal(f.opts().auth.persistSession,false);assert.equal(f.reads(),1);
 await assert.rejects(f.b.getBearer(),/SINGLE_USE/);await f.b.close();await f.b.close();assert.equal(f.signouts(),1);
});
test("failed MFA closes the partial session; failed logout is not reported as success",async()=>{
 const f=setup({fail:true});await assert.rejects(f.b.getBearer(),/AUTH_UNCONFIRMED/);await f.b.close();assert.equal(f.signouts(),1);
 const g=setup({closeFail:true});await g.b.getBearer();await assert.rejects(g.b.close(),/SESSION_CLOSE_UNCONFIRMED/);
});
test("rejects secret key, hosted Auth, refresh, enrollment and administrative endpoints",async()=>{
 const f=setup();assert.throws(()=>createPreviewBootstrap({...f.deps,publicKey:"sb_secret_synthetic"}));await f.b.getBearer();
 const send=f.opts().global.fetch;
 for(const url of ["https://example.supabase.co/auth/v1/user","http://127.0.0.1:54321/auth/v1/token?grant_type=refresh_token","http://127.0.0.1:54321/auth/v1/admin/users","http://127.0.0.1:54321/auth/v1/factors"])
  await assert.rejects(send(url,{method:"POST"}),/DESTINATION_DENIED/);
 await send("http://127.0.0.1:54321/auth/v1/token?grant_type=password",{method:"POST",redirect:"follow"});assert.equal(f.calls.length,1);assert.equal(f.calls[0].opt.redirect,"error");await f.b.close();
});
test("GitHub transport rejects mutation and cross-repo, and never forwards authorization",async()=>{
 const f=setup(),send=f.b.config.githubRequest;
 await assert.rejects(send(api+"/git/refs",{method:"POST",redirect:"error"}));
 await assert.rejects(send("https://api.github.com/repos/other/repo/git/ref/heads/main",{method:"GET",redirect:"error"}));
 await send(api+"/git/ref/heads/main",{method:"GET",redirect:"error",headers:{Authorization:"Bearer synthetic"}});
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].opt.headers.Authorization,undefined);
});
test("journal connector fixes destination and does not load password until driver requests it",async()=>{
 // CI core job has no PostgreSQL environment; do not alter operator environment.
 if(Object.keys(process.env).some(k=>/^PG/i.test(k)))throw Error("unexpected PG environment");
 let loaded=0,opts,closed=0;
 class FakeClient{constructor(o){opts=o;}async connect(){assert.equal(opts.password(),"synthetic");}async end(){closed++;}async query(){return {rows:[]};}}
 const connect=createJournalConnector({Client:FakeClient,readWriterPassword:()=>{loaded++;return "synthetic";}});
 const target={host:"127.0.0.1",port:5432,database:"lcm_sandbox",user:"lcm_sandbox_writer_login"};
 await assert.rejects(connect({...target,port:54322}),/DESTINATION_DENIED/);assert.equal(loaded,0);
 const db=await connect(target);assert.equal(loaded,1);assert.equal(opts.ssl,false);await db.close();assert.equal(closed,1);
});
test("journal connector blocks inherited PG overrides before password or driver",async()=>{
 const prior=process.env.PGOPTIONS;process.env.PGOPTIONS="-c role=postgres";
 try{const connect=createJournalConnector({Client:()=>{throw Error("unexpected");},readWriterPassword:()=>{throw Error("unexpected");}});
 await assert.rejects(connect({host:"127.0.0.1",port:5432,database:"lcm_sandbox",user:"lcm_sandbox_writer_login"}),/ENVIRONMENT_DENIED/);}
 finally{if(prior===undefined)delete process.env.PGOPTIONS;else process.env.PGOPTIONS=prior;}
});