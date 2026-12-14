"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),{join}=require("node:path");
const mod="../tools/content-review/";
const {compare}=require(mod+"access-history.cjs"),audit=require(mod+"access-history-03g6b.json");
const {createDevReader,preview}=require(mod+"editorial-read-server.cjs");
const {repository}=require(mod+"simulation-scope.cjs");
const sha=s=>require("node:crypto").createHash("sha256").update(s).digest("hex");
test("03G.6C exact audited history only, no repair",()=>{
 const git=audit.map(({name,git:version,sha256})=>({name,version,sha256}));
 const dev=audit.map(({name,dev:version,sha256})=>({name,version,sha256})).reverse();
 assert.deepEqual(compare(git,dev).map(x=>x.action),Array(5).fill("preserve"));
 for(const invalid of [dev.slice(1),[...dev,dev[0]],[dev[1],...dev.slice(1)],
     [{...dev[0],sha256:"a".repeat(64)},...dev.slice(1)],git]){
  assert.throws(()=>compare(git,invalid),/DIVERGED/);
 }
});
test("03G.6C six table definitions, session predicate and evidence match full candidates",()=>{
 const file=n=>fs.readFileSync(join(__dirname,mod+n+"-candidate.sql"),"utf8");
 const minimal=file("editorial-read");
 const full=["transactional-reservation","draft-storage","review-queue","review-decisions"].map(file).join("\n");
 const tables=minimal.match(/create table [^]*?\n\);/g);
 assert.equal(tables.length,6);
 for(const ddl of tables)assert.ok(full.includes(ddl));
 for(const fn of ["lcm_content_reservation.valid_at","lcm_review_queue.evidence"]){
  const start=minimal.indexOf("create function "+fn+"(");
  assert.ok(start>=0&&full.includes(minimal.slice(start,minimal.indexOf("$$;",start)+3)));
 }
 assert.equal(minimal.match(/create function /g).length,3);
 assert.doesNotMatch(minimal,/lcm_journal_writer|for share|for update|create role|create schema auth/i);
});
test("03G.6C driver config is server pinned, no supplied URL, unrelated project or service account",async()=>{
 const project="a".repeat(20),pin={environment:"DEV",project,repository,ca:"-----BEGIN CERTIFICATE----- synthetic"};
 const creds={project,user:"lcm_preview_login",password:"x".repeat(32)};
 let options;
 class MockPool{constructor(o){options=o;}on(){}end(){}}
 for(const [p,c] of [[{...pin,environment:"PROD"},creds],[{...pin,repository:"other"},creds],
   [pin,{...creds,project:"b".repeat(20)}],[pin,{...creds,connectionString:"ignored"}],
   [pin,{...creds,user:"service_role"}],[{...pin,ca:""},creds]]){
   assert.throws(()=>createDevReader(MockPool,p,c,{}),/UNAVAILABLE/);
 }
 assert.equal(options,undefined);
 const reader=createDevReader(MockPool,pin,creds,{});
 assert.equal(options.host,"db."+project+".supabase.co");
 assert.equal(options.ssl.rejectUnauthorized,true);
 assert.deepEqual(Object.keys(reader),["read","close"]);
 await reader.close();
});
const uid=i=>String(i).repeat(8)+"-1111-4111-8111-111111111111";
const id=uid(5),author={userId:uid(1),sessionId:uid(2)},reviewer={userId:uid(3),sessionId:uid(4),aal:"aal2"};
const baseSha="a".repeat(40),content="[]",contentDigest=sha(content);
const evidenceHash=sha(["lcm-review-decision-v1",id,"editorial",uid(6),1,0,baseSha,contentDigest,reviewer.userId].join("|"));
const approved={id,authorId:author.userId,reviewerId:reviewer.userId,decisionId:uid(7),content,path:"data_news.json",baseSha,
 review:{kind:"editorial",draftId:uid(6),version:1,lifecycleRevision:0,contentDigest,evidenceHash,reasonCode:"verified_content"}};
const server={participants:async()=>({author,reviewer}),readHead:async()=>baseSha,verifySession:async()=>reviewer};
const req={id,bearer:"synthetic-only"};
function mock(p=approved,change={}){
 const calls=[];
 return {calls,connect:async()=>({release:destroy=>calls.push(destroy?"discard":"release"),query:async(q,args)=>{
  calls.push(q);
  if(q.startsWith("select session_user"))return {rows:[{login:"lcm_preview_login",role:"lcm_preview_reader",db:"postgres",ro:"on",restricted:true,...change}]};
  if(q.startsWith("select lcm_")){
   assert.deepEqual(args,[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId,id,baseSha]);
   return {rows:[{approved:p}]};
  }
 }})};
}
test("03G.6C success has no bearer, identity, content or execution grant",async()=>{
 const pool=mock();
 const result=await preview(server,pool,"postgres",req);
 assert.deepEqual(result,{id,path:approved.path,baseSha,version:1,decisionId:uid(7),contentDigest,previewOnly:true,published:false});
 assert.equal(pool.calls[0],"begin read only");
 assert.deepEqual(pool.calls.slice(-2),["rollback","release"]);
});
test("03G.6C discard failed clients and suppress upstream errors",async()=>{
 for(const pool of [mock(null),mock({...approved,content:"[{}]"}),mock({...approved,authorId:uid(9)}),
  mock(approved,{ro:"off"}),mock(approved,{restricted:false}),mock(approved,{login:"postgres"}),mock(approved,{role:"other"}),mock(approved,{db:"other"})]){
  await assert.rejects(preview(server,pool,"postgres",req),/^Error: PREVIEW_UNAVAILABLE$/);
  assert.equal(pool.calls.at(-1),"discard");
 }
 await assert.rejects(preview(server,{connect:async()=>{throw Error("sensitive detail");}},"postgres",req),/^Error: PREVIEW_UNAVAILABLE$/);
});
test("03G.6C deny identity, session or HEAD changes during read",async()=>{
 for(const [key,replacement] of [["participants",{author:{...author,sessionId:uid(8)},reviewer}],
   ["verifySession",{...reviewer,aal:"aal1"}],["readHead","b".repeat(40)]]){
  let n=0;
  const config={...server,[key]:async()=>++n===1?server[key]():replacement};
  await assert.rejects(preview(config,mock(),"postgres",req),/UNAVAILABLE/);
  assert.equal(n,2);
 }
});
