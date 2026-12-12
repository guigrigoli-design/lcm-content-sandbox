"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{generateKeyPairSync,sign}=require("node:crypto");
const {createAccessVerifier}=require("../tools/content-review/dev-access-verifier.cjs"),{createDevAccessHttp}=require("../tools/content-review/dev-access-http.cjs"),{seal}=require("../tools/content-review/dev-prepared-snapshot.cjs"),fixture=require("../tools/admin-center/fixtures.js");
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"synthetic-key",alg:"RS256",use:"sig"};
const teamOrigin="https://synthetic.cloudflareaccess.com",audience="a".repeat(64),allowedEmail="fixture@example.invalid",origin="https://lcm-eceme-dev.guigrigoli.workers.dev",authOrigin="https://myfgimscxvczmkhxunij.supabase.co",user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const claims={iss:teamOrigin,aud:[audience],type:"app",sub:"synthetic-user",email:allowedEmail,iat:900,nbf:900,exp:1100};
function token(c={},h={},key=privateKey){const body=enc({alg:"RS256",typ:"JWT",kid:jwk.kid,...h})+"."+enc({...claims,...c});return body+"."+sign("RSA-SHA256",Buffer.from(body),key).toString("base64url");}
const bearer=enc({alg:"ES256"})+"."+enc({iss:authOrigin+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:user,session_id:session,iat:900,exp:1100})+".c2ln";
const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]])),s=seal({data:fixture.data,assets});
function setup(){
 let time=1000,active=true,keys=[jwk],advance=false;const calls=[],diagnostics=[];
 const access={teamOrigin,audience,allowedEmail,now:()=>time,request:async(url,opt)=>{calls.push({url,opt});return new Response(JSON.stringify({keys}));}};
 const admin={mode:"development",origin,authOrigin,publishableKey:"sb_publishable_synthetic",now:()=>1000,snapshotRaw:Buffer.from(JSON.stringify(s)),expectedDigest:s.snapshotDigest,request:async(url,opt)=>{calls.push({url,opt});if(url.endsWith("/user"))return new Response(JSON.stringify({id:user,is_anonymous:false}));if(advance)time=1100;return new Response(JSON.stringify(active));}};
 const verify=createAccessVerifier(access,c=>diagnostics.push(c)),handle=createDevAccessHttp({admin,access},c=>diagnostics.push(c));
 const call=(path="/api/admin/snapshot",patch={},body="{}")=>handle(new Request(origin+path,{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":token(),Cookie:"CF_Authorization=synthetic; extra=synthetic","Cf-Access-Authenticated-User-Email":"forged@example.invalid",...patch},body}));
 return {verify,call,calls,diagnostics,access,admin,disable:()=>active=false,keys:k=>keys=k,advance:()=>advance=true};
}
test("signed Access token permits only configured issuer, audience and identity",async()=>{
 const a=setup();assert.deepEqual(await a.verify(token()),{expiresAt:1100});assert.equal(a.calls[0].url,teamOrigin+"/cdn-cgi/access/certs");assert.deepEqual(a.calls[0].opt.headers,{Accept:"application/json"});assert.equal(a.calls[0].opt.redirect,"manual");
 for(const p of [{iss:"https://other.cloudflareaccess.com"},{aud:["b".repeat(64)]},{type:"org"},{email:"other@example.invalid"},{sub:""},{common_name:"service"},{exp:1000},{nbf:1001}])await assert.rejects(a.verify(token(p)),/^Error: ACCESS_DENIED$/);
 assert.equal(a.calls.length,1);
});
test("reject forged signature, untrusted key URL, missing and ambiguous signing keys",async()=>{
 const a=setup(),other=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey;
 await assert.rejects(a.verify(token({}, {},other)),/^Error: ACCESS_DENIED$/);
 await assert.rejects(a.verify(token({},{jku:"https://example.invalid/keys"})),/^Error: ACCESS_DENIED$/);
 a.keys([{...jwk,kid:"other"}]);await assert.rejects(a.verify(token()),/^Error: ACCESS_DENIED$/);
 a.keys([jwk,jwk]);await assert.rejects(a.verify(token()),/^Error: ACCESS_DENIED$/);
 a.keys([jwk]);await a.verify(token());
});
test("edge permits valid Access plus current Supabase MFA and strips cookies and edge identity",async()=>{
 const a=setup();const r=await a.call();assert.equal(r.status,200);assert.equal((await r.json()).data.snapshotDigest,s.snapshotDigest);assert.match(r.headers.get("cache-control"),/no-store/);
 assert.deepEqual(a.calls.map(x=>x.url),[teamOrigin+"/cdn-cgi/access/certs",authOrigin+"/auth/v1/user",authOrigin+"/rest/v1/rpc/lcm_admin_session_valid",authOrigin+"/auth/v1/user",authOrigin+"/rest/v1/rpc/lcm_admin_session_valid"]);
 for(const c of a.calls){assert.equal(c.opt.redirect,"manual");const h=new Headers(c.opt.headers);assert.equal(h.has("cookie"),false);assert.equal(h.has("cf-access-jwt-assertion"),false);assert.equal(h.has("cf-access-authenticated-user-email"),false);if(c.url.startsWith(authOrigin))assert.equal(h.get("authorization"),"Bearer "+bearer);}
 a.disable();assert.equal((await a.call()).status,403);
});
test("missing or invalid Access blocks before Supabase; valid Access alone insufficient",async()=>{
 const a=setup();for(const patch of [{"Cf-Access-Jwt-Assertion":""},{"Cf-Access-Jwt-Assertion":token({email:"other@example.invalid"})}])assert.equal((await a.call(undefined,patch)).status,403);
 assert.equal(a.calls.length,0);
 assert.equal((await a.call(undefined,{Authorization:""})).status,401);
 assert.equal(a.calls.length,1);
});
test("reject cross-origin and write paths before any external call",async()=>{
 const a=setup();assert.equal((await a.call(undefined,{Origin:"https://cienciasmilitares.org"})).status,403);assert.equal((await a.call("/api/admin/submit")).status,404);assert.equal((await a.call("/api/admin/snapshot?x=1")).status,404);assert.equal(a.calls.length,0);
});
test("Access expiry during request suppresses result; config fail closed",async()=>{
 const a=setup();a.advance();assert.equal((await a.call()).status,403);
 assert.throws(()=>createAccessVerifier({...a.access,teamOrigin:"https://example.invalid"}),/ACCESS_CONFIG_REQUIRED/);
 assert.throws(()=>createAccessVerifier({...a.access,audience:"not-an-aud"}),/ACCESS_CONFIG_REQUIRED/);
 assert.throws(()=>createDevAccessHttp({admin:{...a.admin,origin:"https://cienciasmilitares.org"},access:a.access}),/DEV_CONFIG_REQUIRED/);
});

test("diagnostic codes identify rejecting boundary without changing the public response",async()=>{
 const a=setup();let r=await a.call(undefined,{"Cf-Access-Jwt-Assertion":""});assert.equal(r.status,403);assert.deepEqual(await r.json(),{ok:false,error:"FORBIDDEN"});assert.deepEqual(a.diagnostics.splice(0),["ACCESS_ASSERTION_FORMAT","EDGE_ACCESS"]);
 r=await a.call(undefined,{"Cf-Access-Jwt-Assertion":token({aud:["b".repeat(64)]})});assert.equal(r.status,403);assert.deepEqual(await r.json(),{ok:false,error:"FORBIDDEN"});assert.deepEqual(a.diagnostics.splice(0),["ACCESS_AUDIENCE","EDGE_ACCESS"]);
 a.disable();r=await a.call();assert.equal(r.status,403);assert.deepEqual(await r.json(),{ok:false,error:"FORBIDDEN"});assert.deepEqual(a.diagnostics.splice(0),["SUPABASE_ADMIN_RPC","EDGE_INNER_DENIED"]);
});

test("Access header typ is optional, but signed application claims and all authorization remain mandatory",async()=>{
 const a=setup(),r=await a.call(undefined,{"Cf-Access-Jwt-Assertion":token({},{typ:undefined})});assert.equal(r.status,200);assert.equal((await r.json()).data.snapshotDigest,s.snapshotDigest);assert.deepEqual(a.diagnostics,[]);assert.equal(a.calls.length,5);
 await assert.rejects(a.verify(token({type:"org"},{typ:undefined})),/^Error: ACCESS_DENIED$/);assert.deepEqual(a.diagnostics.splice(0),["ACCESS_IDENTITY"]);
 const other=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey;await assert.rejects(a.verify(token({},{typ:undefined},other)),/^Error: ACCESS_DENIED$/);assert.deepEqual(a.diagnostics.splice(0),["ACCESS_SIGNATURE"]);
});
test("invalid explicit types, unsupported algorithms and untrusted header fields fail before network",async()=>{
 const a=setup();for(const [header,code] of [[{alg:"none"},"ACCESS_HEADER_ALGORITHM"],[{alg:"HS256"},"ACCESS_HEADER_ALGORITHM"],[{typ:"at+jwt"},"ACCESS_HEADER_TYPE"],[{typ:null},"ACCESS_HEADER_TYPE"],[{kid:undefined},"ACCESS_HEADER_KID"],[{kid:"../key"},"ACCESS_HEADER_KID"],[{crit:["test"]},"ACCESS_HEADER_UNSUPPORTED"],[{jku:"https://example.invalid/key"},"ACCESS_HEADER_UNSUPPORTED"],[{jwk:{}},"ACCESS_HEADER_UNSUPPORTED"],[{x5u:"https://example.invalid/cert"},"ACCESS_HEADER_UNSUPPORTED"],[{cty:"JWT"},"ACCESS_HEADER_UNSUPPORTED"],[{b64:false},"ACCESS_HEADER_UNSUPPORTED"]]){
  const r=await a.call(undefined,{"Cf-Access-Jwt-Assertion":token({},header)});assert.equal(r.status,403);assert.deepEqual(await r.json(),{ok:false,error:"FORBIDDEN"});assert.deepEqual(a.diagnostics.splice(0),[code,"EDGE_ACCESS"]);
 }assert.equal(a.calls.length,0);
});

test("JWKS redirects, transport errors and invalid bodies have separate fail-closed diagnostics",async()=>{
 const a=setup();
 for(const [response,code] of [[()=>{throw new TypeError("synthetic unsupported option");},"ACCESS_JWKS_FETCH"],...[301,302,303,307,308,403,500].map(status=>[()=>new Response(null,{status,headers:{Location:"https://example.invalid/key"}}),"ACCESS_JWKS_HTTP"]),[()=>new Response("not json"),"ACCESS_JWKS_BODY"],[()=>new Response(JSON.stringify({keys:[]})),"ACCESS_JWKS_BODY"]]){
  const calls=[],diagnostics=[];const v=createAccessVerifier({...a.access,request:async(url,opt)=>{calls.push(url);assert.equal(opt.redirect,"manual");return response();}},c=>diagnostics.push(c));await assert.rejects(v(token()),/^Error: ACCESS_DENIED$/);assert.deepEqual(calls,[teamOrigin+"/cdn-cgi/access/certs"]);assert.deepEqual(diagnostics,[code]);
 }
});
