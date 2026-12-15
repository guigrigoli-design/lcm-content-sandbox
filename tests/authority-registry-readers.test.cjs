"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createRegistryReaders}=require("../tools/content-review/authority-registry/readers.cjs");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const q={accessIssuer:"https://lcm-access-synthetic.invalid",accessAudience:"a".repeat(64),authIssuer:"https://lcm-synthetic.invalid/auth/v1",accessSubject:id(1),userId:id(2)};
const s={userId:id(2),sessionId:id(3),role:"reviewer",head:"a".repeat(40),action:"list",page:"received",proposal:null,mandate:null};
test("03G.7F.4 distinct trusted readers, fixed parameterized queries and local-only gate",async()=>{
 const calls=[],queryLinks=async(sql,args)=>{calls.push({sql,args});return {rows:[{value:[]}]};},queryGrants=async(sql,args)=>{calls.push({sql,args});return {rows:[{value:{authority:null,grants:[]}}]};};
 const options={mode:"local-test",authorityId:id(4),queryLinks,queryGrants},r=createRegistryReaders(options);
 assert.deepEqual(await r.readLinks(q),[]);assert.deepEqual(await r.readAuthorization(s),{authority:null,grants:[]});
 assert.deepEqual(calls[0].args,[id(1),id(2)]);assert.deepEqual(calls[1].args,[id(4),id(2),id(3),"reviewer",s.head,"list","received",null,null]);
 assert.match(calls[0].sql,/read_links\(\$1::uuid,\$2::uuid\)/);assert.match(calls[1].sql,/read_grant\(\$1::uuid/);
 for(const patch of [{mode:"production"},{authorityId:"invalid"},{queryGrants:queryLinks}])assert.throws(()=>createRegistryReaders({...options,...patch}),/REGISTRY_UNAVAILABLE/);
 await assert.rejects(r.readLinks({...q,authIssuer:"https://other.invalid"}),/REGISTRY_UNAVAILABLE/);
 await assert.rejects(r.readAuthorization({...s,head:"injection"}),/REGISTRY_UNAVAILABLE/);
 assert.equal(calls.length,2);
});
test("03G.7F.4 provider failure and malformed result fail closed",async()=>{
 for(const queryLinks of [async()=>{throw Error("secret");},async()=>({rows:[]}),async()=>({rows:[{value:[],extra:"private"}]})]){
  const r=createRegistryReaders({mode:"local-test",authorityId:id(4),queryLinks,queryGrants:async()=>({rows:[]})});
  await assert.rejects(r.readLinks(q),/^Error: REGISTRY_UNAVAILABLE$/);
  await assert.rejects(r.readAuthorization(s),/^Error: REGISTRY_UNAVAILABLE$/);
 }
});
