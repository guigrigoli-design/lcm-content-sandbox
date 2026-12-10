"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createSessionVerifier}=require("../tools/content-review/supabase-session-verifier.cjs"),{verifyActor}=require("../tools/content-review/gate.cjs");
const origin="https://synthetic.supabase.co",userId="11111111-1111-4111-8111-111111111111",sessionId="22222222-2222-4222-8222-222222222222",now=()=>1000;
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const claims={iss:origin+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:userId,session_id:sessionId,iat:900,exp:1100};
const token=(c={},h={})=>enc({alg:"ES256",...h})+"."+enc({...claims,...c})+".c2ln";
const authorization={userId,sessionId,role:"administrator",aal:"aal2",active:true,sessionValid:true};
function setup(overrides={}){
 const calls=[],lookup=[];
 const verify=createSessionVerifier({origin,publishableKey:"sb_publishable_synthetic",now,request:async(url,opt)=>{calls.push({url,opt});return new Response(JSON.stringify({id:userId,is_anonymous:false,user_metadata:{role:"administrator"}}));},lookupAuthorization:async x=>{lookup.push(x);return authorization;},...overrides});
 return {verify,calls,lookup};
}
test("verified Auth response and current authorization bind exact user and session",async()=>{
 const {verify,calls,lookup}=setup(),bearer=token(),a=await verify(bearer);
 assert.deepEqual(verifyActor(a),{userId,sessionId});assert.deepEqual(lookup,[{userId,sessionId}]);assert.equal(calls[0].url,origin+"/auth/v1/user");assert.equal(calls[0].opt.headers.Authorization,"Bearer "+bearer);assert.equal(calls[0].opt.redirect,"error");
});
test("malformed, expired, anonymous, wrong issuer and AAL1 rejected before transport",async()=>{
 const {verify,calls}=setup();
 for(const t of ["invalid",token({exp:1000}),token({aal:"aal1"}),token({is_anonymous:true}),token({iss:"https://other.supabase.co/auth/v1"}),token({aud:"other"}),token({session_id:"bad"}),token({},{alg:"none"})])await assert.rejects(verify(t),/FORBIDDEN/);
 assert.equal(calls.length,0);
});
test("Auth server rejects forged token and no lookup follows",async()=>{
 const {verify,lookup}=setup({request:async()=>new Response("{}",{status:401})});
 await assert.rejects(verify(token()),/FORBIDDEN/);assert.equal(lookup.length,0);
});
test("current authorization overrides stale role and session claims",async()=>{
 for(const a of [null,{...authorization,active:false},{...authorization,sessionValid:false},{...authorization,aal:"aal1"},{...authorization,role:"researcher"},{...authorization,sessionId:userId}]){
  const {verify}=setup({lookupAuthorization:async()=>a});await assert.rejects(verify(token()),/FORBIDDEN/);
 }
});
test("Auth identity mismatch and backend failure fail closed",async()=>{
 for(const request of [async()=>new Response(JSON.stringify({id:sessionId,is_anonymous:false})),async()=>{throw Error("secret");}]){
  const {verify}=setup({request});await assert.rejects(verify(token()),/^Error: FORBIDDEN$/);
 }
});
test("authorization is never cached and expiry is rechecked",async()=>{
 let active=true,t=1000;const {verify}=setup({now:()=>t,lookupAuthorization:async()=>({...authorization,active})});
 await verify(token());active=false;await assert.rejects(verify(token()),/FORBIDDEN/);
 active=true;t=1100;await assert.rejects(verify(token()),/FORBIDDEN/);
});
