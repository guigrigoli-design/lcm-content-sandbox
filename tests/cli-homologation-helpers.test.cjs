"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {parseStatus,totp,localSetupFetch,validateCliResult}=require("../tools/content-review/cli-homologation-helpers.cjs");
test("local status rejects hosted or conflicting URLs and duplicate keys",()=>{
 const valid='API_URL="http://127.0.0.1:54321"\nANON_KEY="public"\nSERVICE_ROLE_KEY="service"';
 assert.deepEqual(parseStatus(valid),{publicKey:"public",service:"service"});
 assert.throws(()=>parseStatus(valid.replace("127.0.0.1:54321","example.com")));
 assert.throws(()=>parseStatus(valid+"\nSUPABASE_URL=https://example.com"));
 assert.throws(()=>parseStatus(valid+"\nANON_KEY=other"));
});
test("TOTP matches RFC 6238 six-digit truncation and rejects invalid seed",()=>{
 assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",59000),"287082");
 assert.throws(()=>totp("invalid!"));
});
test("provisioning transport is local-only, disallows redirects and restricts user deletion",async()=>{
 const calls=[],send=localSetupFetch(async(...args)=>{calls.push(args);return true;});
 for(const u of ["https://example.supabase.co/auth/v1/admin/users","http://127.0.0.1:54321/auth/v1/invite","http://127.0.0.1:54321/auth/v1/admin/users/invalid"])await assert.rejects(send(u,{method:"POST"}));
 await send("http://127.0.0.1:54321/auth/v1/admin/users/11111111-1111-4111-8111-111111111111",{method:"DELETE",redirect:"follow"});
 assert.equal(calls.length,1);assert.equal(calls[0][1].redirect,"error");
});
test("CLI result binds path, base, synthetic title, diff and digest",()=>{
 const base="a".repeat(40),path="data_news.json",content=JSON.stringify([{title:{pt:"Synthetic — homologação local"}}]);
 const out={repository:"guigrigoli-design/lcm-content-sandbox",repositoryId:1489289295,baseSha:base,path,content,requiresHumanReview:true,changes:[{index:0,operation:"update",fields:["title"]}],digest:createHash("sha256").update(JSON.stringify({path,baseSha:base,content})).digest("hex")};
 assert.equal(validateCliResult(out,"news",base),true);
 for(const x of [{...out,content:"[]"},{...out,baseSha:"b".repeat(40)},{...out,repositoryId:1}])assert.throws(()=>validateCliResult(x,"news",base));
});

test("Windows JavaScript entrypoints parse without executing or loading credentials",()=>{
 const fs=require("node:fs"),path=require("node:path"),{Script}=require("node:vm");
 for(const name of ["windows-private-bootstrap.cjs","windows-cli-homologation.cjs","local-command.cjs"])new Script(fs.readFileSync(path.join(__dirname,"../tools/content-review",name),"utf8"),{filename:name});
});

test("synthetic cleanup sends explicit hard delete once, only to confirmed local UUID",async()=>{
 const {deleteSyntheticUser}=require("../tools/content-review/cli-homologation-helpers.cjs");
 const id="11111111-1111-4111-8111-111111111111",calls=[];
 const args={id,service:"synthetic-service",confirm:async x=>x===id,fetchImpl:async(u,o)=>{calls.push([u,o]);return {status:200};}};
 assert.equal(await deleteSyntheticUser(args),200);
 assert.equal(calls.length,1);
 assert.equal(calls[0][0],"http://127.0.0.1:54321/auth/v1/admin/users/"+id);
 assert.equal(calls[0][1].method,"DELETE");
 assert.equal(calls[0][1].redirect,"error");
 assert.deepEqual(JSON.parse(calls[0][1].body),{should_soft_delete:false});
 assert.equal(calls[0][1].headers.Authorization,"Bearer synthetic-service");
 await assert.rejects(deleteSyntheticUser({...args,confirm:async()=>false}),/IDENTITY_UNCONFIRMED/);
 await assert.rejects(deleteSyntheticUser({...args,id:"invalid"}),/INPUT_DENIED/);
 assert.equal(calls.length,1);
});
test("cleanup rejects HTTP errors and ambiguous transport without retry or leaking error text",async()=>{
 const {deleteSyntheticUser}=require("../tools/content-review/cli-homologation-helpers.cjs");
 const args={id:"11111111-1111-4111-8111-111111111111",service:"synthetic-service",confirm:async()=>true};
 let n=0;
 await assert.rejects(deleteSyntheticUser({...args,fetchImpl:async()=>{n++;return {status:500};}}),/CLEANUP_HTTP_500/);
 assert.equal(n,1);
 await assert.rejects(deleteSyntheticUser({...args,fetchImpl:async()=>{n++;throw Error("secret-data");}}),{message:"CLEANUP_TRANSPORT_UNCONFIRMED"});
 assert.equal(n,2);
 assert.equal(await deleteSyntheticUser({...args,fetchImpl:async()=>({status:204})}),204);
});
