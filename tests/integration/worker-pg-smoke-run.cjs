"use strict";
const assert=require("node:assert/strict"),{spawn}=require("node:child_process"),{setTimeout:delay}=require("node:timers/promises"),{randomUUID}=require("node:crypto");
const origin="http://127.0.0.1:18768";
module.exports=async function exercise({request,withdraw,server,reviewers,receipt,receiptCount,db}){
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGHOST,"127.0.0.1");
 assert.equal((await db.query("select current_database() as db")).rows[0].db,"lcm_local_increment");
 const {createDistributedCheckpoint}=require("../../tools/content-review/distributed-checkpoint/server.cjs");
 const api=createDistributedCheckpoint(server,reviewers,receipt);
 const first=await request(),second=await request(true),attempt=randomUUID();
 const v=await api.view(first);await api.reserve({...first,binding:v.binding,attempt});
 await api.decide({...first,attempt,decision:"approve",reasonCode:"verified_content"});
 const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false",
  CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_QUEUE:"postgres://lcm_queue_login:synthetic-queue-only@127.0.0.1:5432/lcm_local_increment",
  CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_RECEIPT:"postgres://lcm_receipt_login:synthetic-receipt-only@127.0.0.1:5432/lcm_local_increment",
  CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ASSESSMENT:"postgres://lcm_assessment_login:synthetic-assessment-only@127.0.0.1:5432/lcm_local_increment"};
 const child=spawn("npx",["--yes","wrangler@4.171.1","dev","--local","--ip","127.0.0.1","--port","18768","--config","tests/integration/wrangler-worker-pg-smoke.json"],{env,detached:true,stdio:["ignore","pipe","pipe"]});
 let log="",ended=false,spawnError;
 for(const stream of [child.stdout,child.stderr])stream.on("data",b=>{log=(log+b.toString()).slice(-12000);});
 child.on("error",e=>{spawnError=e;ended=true;});child.on("exit",()=>{ended=true;});
 const call=async(c,token="reviewer",headers={})=>{
  const r=await fetch(origin+"/console",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+token,"Content-Type":"application/json",...headers},
   body:JSON.stringify(c),signal:AbortSignal.timeout(20000)});
  assert.equal(r.headers.get("cache-control"),"no-store");
  return {status:r.status,body:await r.json()};
 };
 const ref=(r,action,extra={})=>({page:"received",id:r.id,mandate:r.mandate,action,...extra});
 try{
  let ready=false;
  for(let i=0;i<90&&!ended;i++){
   try{const r=await fetch(origin,{signal:AbortSignal.timeout(1000)});if(r.ok&&await r.text()==="READY"){ready=true;break;}}catch{}
   await delay(1000);
  }
  assert(ready,"LOCAL_WORKER_PG_NOT_READY");
  const list=await call({action:"list",page:"received"});
  assert.equal(list.status,200);assert.equal(list.body.items.find(r=>r.id===first.id).checkpoint,"recorded");
  const own=await call({action:"list",page:"mine"},"author");assert.equal(own.status,200);assert(own.body.items.some(r=>r.id===first.id));assert(!("mandate" in own.body.items[0]));
  const proof=await call(ref(first,"read",{attempt}));assert.equal(proof.status,200);assert.equal(proof.body.result.state,"confirmed");
  const opened=await call(ref(second,"open"));assert.equal(opened.status,200);assert.equal(opened.body.checkpoint.state,"not_observed");
  assert.equal(opened.body.view.content[0].title.pt,"Teste");
  assert.equal((await call(ref(second,"status"))).status,200);
  assert.equal((await call(ref(second,"open"),"author")).status,409);
  assert.equal((await call(ref(first,"read",{attempt:randomUUID()}))).status,409);
  assert.equal((await call(ref(second,"save",{attempt:randomUUID(),binding:opened.body.view.binding}))).status,403);
  assert.equal((await call(ref(first,"write",{attempt,decision:"approve",reasonCode:"verified_content"}))).status,403);
  assert.equal(await receiptCount(first.id),1);assert.equal(await receiptCount(second.id),0);
  await withdraw(first);assert.equal((await call(ref(first,"read",{attempt}))).status,409);
  await withdraw(second);
  console.log("WORKER_PG_TRANSPORT_OK: local workerd, segregated PostgreSQL identities, real queue and receipt, no worker mutations");
 }catch(e){console.error("Local workerd diagnostic (synthetic only):",log.replace(/postgres(?:ql)?:\/\/[^\s"']+/g,"[REDACTED_DSN]"));throw spawnError||e;}
 finally{
  if(child.pid){try{process.kill(-child.pid,"SIGTERM");}catch{}}
  for(let i=0;i<30&&!ended;i++)await delay(100);
  if(child.pid){try{process.kill(-child.pid,"SIGKILL");}catch{}}
 }
};
