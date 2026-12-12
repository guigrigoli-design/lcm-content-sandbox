"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createDevAdminHttp}=require("../tools/content-review/dev-admin-http.cjs"),{seal}=require("../tools/content-review/dev-prepared-snapshot.cjs"),fixture=require("../tools/admin-center/fixtures.js");
const origin="https://lcm-eceme-dev.guigrigoli.workers.dev",authOrigin="https://myfgimscxvczmkhxunij.supabase.co",user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
const s=seal({data:fixture.data,assets}),enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const bearer=enc({alg:"ES256"})+"."+enc({iss:authOrigin+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:user,session_id:session,iat:900,exp:1100})+".c2ln";
const base=Object.fromEntries(["repository","repositoryId","environment","schema","baseRevision","snapshotDigest"].map(k=>[k,s[k]]));
function setup(){
 let active=true,count=0,denyAt=Infinity;
 const config={mode:"development",origin,authOrigin,publishableKey:"sb_publishable_synthetic",now:()=>1000,snapshotRaw:Buffer.from(JSON.stringify(s)),expectedDigest:s.snapshotDigest,request:async(url,opt)=>{
  assert.equal(opt.headers.Authorization,"Bearer "+bearer);
  if(url===authOrigin+"/auth/v1/user")return new Response(JSON.stringify({id:user,is_anonymous:false}));
  assert.equal(url,authOrigin+"/rest/v1/rpc/lcm_admin_session_valid");return new Response(JSON.stringify(active&&++count<denyAt));
 }};
 const handle=createDevAdminHttp(config);
 const call=(path,body={},headers={})=>handle(new Request(origin+path,{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json",...headers},body:JSON.stringify(body)}));
 return {call,config,disable:()=>{active=false;},denyAt:n=>{denyAt=n;},count:()=>count};
}
const editorial=()=>({kind:"institutional-dev-editorial-request-v1",...base,path:"data_intro.json",content:JSON.stringify({...s.data.intro,pt:"Texto institucional de ensaio"})});
test("snapshot is authenticated and immutable; no storage or write endpoint",async()=>{
 const a=setup();const r=await a.call("/api/admin/snapshot");assert.equal(r.status,200);assert.match(r.headers.get("cache-control"),/no-store/);const v=(await r.json()).data;assert.equal(v.snapshotDigest,s.snapshotDigest);assert.deepEqual(v.data,s.data);assert.equal(v.writeEnabled,false);
 for(const p of ["/api/admin/submit","/api/admin/admission/submit","/api/admin/rehearse","/api/admin/reconcile","/api/admin/decision/record"])assert.equal((await a.call(p)).status,404);
 a.disable();assert.equal((await a.call("/api/admin/snapshot")).status,403);
});
test("editorial proposal binds exact migrated baseline and never mutates it",async()=>{
 const a=setup();const r=await a.call("/api/admin/prepare",{raw:JSON.stringify(editorial())});assert.equal(r.status,200);const v=(await r.json()).data;
 assert.equal(v.kind,"institutional-dev-editorial-proposal-v1");assert.equal(v.snapshotDigest,s.snapshotDigest);assert.equal(v.writeEnabled,false);assert.equal(v.proposedData.pt,"Texto institucional de ensaio");assert.match(v.digest,/^[a-f0-9]{64}$/);
 const current=(await (await a.call("/api/admin/snapshot")).json()).data;assert.deepEqual(current.data,s.data);
});
test("wrong namespace, digest, revision and cross-origin/cookie requests rejected",async()=>{
 const a=setup();for(const [patch,status] of [[{kind:"institutional-editorial-local-request-v1"},400],[{snapshotDigest:"a".repeat(64)},409],[{baseRevision:"a".repeat(40)},409],[{environment:"production-candidate"},400]])assert.equal((await a.call("/api/admin/prepare",{raw:JSON.stringify({...editorial(),...patch})})).status,status);
 assert.equal((await a.call("/api/admin/snapshot",{}, {Origin:"https://cienciasmilitares.org"})).status,403);
 assert.equal((await a.call("/api/admin/snapshot",{}, {Cookie:"synthetic=value"})).status,400);
 assert.equal((await a.call("/api/admin/snapshot",{}, {Authorization:"Bearer invalid"})).status,401);
 assert.throws(()=>createDevAdminHttp({...a.config,origin:"https://cienciasmilitares.org"}),/DEV_CONFIG_REQUIRED/);
});
test("revocation during preparation rejects result",async()=>{const a=setup();a.denyAt(3);assert.equal((await a.call("/api/admin/prepare",{raw:JSON.stringify(editorial())})).status,403);});
test("admission prepares two files and retains original student until approved",async()=>{
 const a=setup(),student=s.data.ic.students[0],studentDigest=createHash("sha256").update(JSON.stringify(student)).digest("hex");
 // Fixture researchers and IC students have overlapping CV identifiers by design.
 // Use a separate synthetic baseline with distinct valid student identities.
 const data=structuredClone(fixture.data);data.ic.students[0].lattes="https://lattes.cnpq.br/0000000000000010";data.ic.students[1].lattes="https://lattes.cnpq.br/0000000000000011";
 const next=seal({data,assets}),h=createDevAdminHttp({...a.config,snapshotRaw:Buffer.from(JSON.stringify(next)),expectedDigest:next.snapshotDigest});
 const e={kind:"institutional-dev-admission-request-v1",...base,snapshotDigest:next.snapshotDigest,index:0,studentDigest:createHash("sha256").update(JSON.stringify(data.ic.students[0])).digest("hex"),domain_id:2,role:{pt:"Pesquisador",en:"Researcher",es:"Investigador"},photo:"synthetic-portrait-a.png"};
 const call=(p,b)=>h(new Request(origin+p,{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json"},body:JSON.stringify(b)}));
 const r=await call("/api/admin/admission/prepare",{raw:JSON.stringify(e)});assert.equal(r.status,200);const v=(await r.json()).data;assert.equal(v.admissionEffective,false);assert.equal(v.atomicFilesRequired,true);assert.equal(v.proposedFiles["data_ic.json"].students.length,data.ic.students.length-1);assert.equal(v.proposedFiles["data_researchers.json"].at(-1).domain_id,2);assert.deepEqual(v.history.student,data.ic.students[0]);
 const current=(await (await call("/api/admin/snapshot",{})).json()).data;assert.deepEqual(current.data.ic.students,data.ic.students);assert.ok(current.data.ic.students.every(x=>!Object.hasOwn(x,"domain_id")));
});
