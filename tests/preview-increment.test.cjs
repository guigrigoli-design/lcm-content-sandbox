"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const dir=join(__dirname,"../tools/content-review");
const {compare,files}=require(join(dir,"access-history.cjs"));
const audit=require(join(dir,"access-history-03g6b.json"));
const sql=name=>readFileSync(join(dir,name+".sql"),"utf8");
const original=sql("editorial-read-candidate");
const install=sql("preview-increment/install");
const suspend=sql("preview-increment/suspend");
test("03G.6D checked-in site snapshots match all five 03G.6B hashes",()=>{
 const local=files(join(__dirname,"fixtures/access-03g6d"));
 const audited=audit.map(({dev:version,name,sha256})=>({version,name,sha256}));
 const plans=compare(local,audited);
 assert.deepEqual(plans.map(p=>p.action),Array(5).fill("preserve"));
 assert.throws(()=>compare(local.slice(1),audited),/DIVERGED/);
});
test("03G.6D six original table definitions and evidence retained with one scoped permission table",()=>{
 const tables=original.match(/create table [^]*?\n\);/g);
 assert.equal(tables.length,6);
 for(const table of tables)assert.ok(install.includes(table));
 const evidence=original.match(/create function lcm_review_queue\.evidence[^]*?\$\$;/)[0];
 assert.ok(install.includes(evidence));
 assert.equal(install.match(/create table /g).length,7);
 assert.equal(install.match(/enable row level security/g).length,7);
 assert.equal(install.match(/grant execute on function /g).length,1);
});
test("03G.6D scripts are transaction bodies with no identities, hosted settings or data deletion",()=>{
 for(const text of [install,suspend]){
  assert.match(text,/current_database\(\)<>'lcm_local_increment'/);
  assert.match(text,/pg_try_advisory_xact_lock\(306,614\)/);
  assert.doesNotMatch(text,/^\s*(commit|rollback|truncate|insert into|update |delete from|drop (schema|table|index)|alter role|create (user|role)|alter table (auth|public)\.|grant .* on auth\.)/im);
  assert.doesNotMatch(text,/password|connectionstring|https?:\/\//i);
 }
 assert.match(suspend,/revoke execute on function lcm_review_queue\.approved_preview/);
});
