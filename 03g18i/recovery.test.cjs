"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {spawnSync,spawn}=require("node:child_process"),{DatabaseSync}=require("node:sqlite");
const {open,stages}=require("./recovery.cjs");
const cli=join(__dirname,"recovery.cjs");
function fixture(t){const dir=mkdtempSync(join(tmpdir(),"lcm-03g18i-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));const o=open(dir);o.close();return dir;}
const invoke=(dir,s,f="",r=true)=>spawnSync(process.execPath,[cli,dir,s,f,r?"fixture-replay":""],{encoding:"utf8",timeout:15000});
const ok=(dir,s,f="",r=true)=>{const x=invoke(dir,s,f,r);assert.equal(x.status,0,x.stderr);return JSON.parse(x.stdout);};
function inspect(dir){const o=open(dir);try{return o.inspect();}finally{o.close();}}
function preceding(dir,s){for(const p of stages.slice(0,stages.indexOf(s)))ok(dir,p);}
function mutate(dir,file,sql){const d=new DatabaseSync(join(dir,file));try{d.exec(sql);}finally{d.close();}}
function child(dir,s){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[cli,dir,s,"","fixture-replay"]);let out="",err="";p.stdout.on("data",d=>out+=d);p.stderr.on("data",d=>err+=d);p.on("error",reject);p.on("close",code=>resolve({code,out,err}));});}
for(const s of stages)for(const [fault,code] of [["after-intent",91],["after-effect",92],["after-readback",93]]){
 test(s+" crash "+fault+"; recover from separate process",t=>{
  const d=fixture(t);preceding(d,s);const n=stages.indexOf(s);
  assert.equal(invoke(d,s,fault).status,code);
  let a=inspect(d);assert.equal(a.operations.at(-1).state,"pending");assert.equal(a.effects.length,n+(fault==="after-intent"?0:1));
  const state=ok(d,s,"",false).state;
  if(fault==="after-intent"){assert.equal(state,"reconciliation_required");assert.equal(inspect(d).effects.length,n);assert.equal(ok(d,s).state,"confirmed");}
  else assert.equal(state,"confirmed");
  assert.equal(ok(d,s).state,"already_confirmed");
  a=inspect(d);assert.equal(a.effects.length,n+1);assert.equal(a.events.length,(n+1)*2);assert.equal(a.operations.at(-1).state,"confirmed");
  for(const rest of stages.slice(n+1))ok(d,rest);
  a=inspect(d);assert.equal(a.effects.length,4);assert.equal(a.events.length,8);assert.equal(a.traffic,"baseline-v1");assert.equal(a.publication,"BLOCKED");
 });
}
for(const s of stages)test(s+" concurrent duplicate delivery",async t=>{
 const d=fixture(t);preceding(d,s);const n=stages.indexOf(s);
 const runs=await Promise.all(Array.from({length:5},()=>child(d,s)));for(const x of runs)assert.equal(x.code,0,x.err);
 assert.equal(runs.filter(x=>JSON.parse(x.out).state==="confirmed").length,1);
 const a=inspect(d);assert.equal(a.effects.length,n+1);assert.equal(a.events.length,(n+1)*2);
});
test("out-of-order promotion blocked",t=>{const d=fixture(t);assert.match(invoke(d,"promote").stderr,/PREDECESSOR_NOT_CONFIRMED/);assert.equal(inspect(d).effects.length,0);});
test("unknown stage blocked",t=>{const d=fixture(t);assert.match(invoke(d,"publish_prod").stderr,/UNKNOWN_STAGE/);assert.equal(inspect(d).effects.length,0);});
test("tampered provider proof fails closed",t=>{const d=fixture(t);assert.equal(invoke(d,"merge","after-effect").status,92);mutate(d,"provider.sqlite","UPDATE effects SET proof='{}'");assert.match(invoke(d,"merge").stderr,/PROVIDER_EVIDENCE_MISMATCH/);assert.equal(inspect(d).operations[0].state,"pending");});
test("traffic drift blocks reconciliation",t=>{const d=fixture(t);preceding(d,"promote");assert.equal(invoke(d,"promote","after-effect").status,92);mutate(d,"provider.sqlite","UPDATE traffic SET marker='unexpected'");assert.match(invoke(d,"promote").stderr,/PROVIDER_TRAFFIC_DRIFT/);assert.equal(inspect(d).operations.at(-1).state,"pending");});
test("lost confirmed effect must never replay",t=>{const d=fixture(t);ok(d,"merge");mutate(d,"provider.sqlite","DELETE FROM effects");assert.match(invoke(d,"merge").stderr,/CONFIRMED_EFFECT_MISSING_OR_CHANGED/);assert.equal(inspect(d).effects.length,0);});
test("prior confirmed missing effect blocks next stage",t=>{const d=fixture(t);ok(d,"merge");mutate(d,"provider.sqlite","DELETE FROM effects");assert.match(invoke(d,"upload").stderr,/PROVIDER_EVIDENCE_MISMATCH/);assert.equal(inspect(d).effects.length,0);});
test("audit log is append-only via ordinary SQL",t=>{const d=fixture(t);ok(d,"merge");assert.throws(()=>mutate(d,"journal.sqlite","DELETE FROM events"),/append only/);assert.throws(()=>mutate(d,"journal.sqlite","UPDATE events SET event='x'"),/append only/);});
test("receipt replay after complete rollback does not change traffic",t=>{const d=fixture(t);stages.forEach(s=>ok(d,s));stages.forEach(s=>assert.equal(ok(d,s).state,"already_confirmed"));const a=inspect(d);assert.equal(a.traffic,"baseline-v1");assert.equal(a.effects.length,4);assert.equal(a.events.length,8);});
