"use strict";
const assert=require("node:assert/strict"),{spawn}=require("node:child_process"),{setTimeout:delay}=require("node:timers/promises"),{randomUUID}=require("node:crypto");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false",
 CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_QUEUE:"postgres://lcm_queue_login:synthetic-queue-only@127.0.0.1:5432/lcm_local_increment",
 CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_RECEIPT:"postgres://lcm_receipt_login:synthetic-receipt-only@127.0.0.1:5432/lcm_local_increment",
 CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ASSESSMENT:"postgres://lcm_assessment_login:synthetic-assessment-only@127.0.0.1:5432/lcm_local_increment"};
function start(instance){
 const port=instance==="a"?18769:18770,origin="http://127.0.0.1:"+port;
 const child=spawn("npx",["--yes","wrangler@4.171.1","dev","--local","--ip","127.0.0.1","--port",String(port),
  "--inspector-port",String(port+100),"--config","tests/integration/wrangler-worker-pg-write-"+instance+".json"],{env,detached:true,stdio:["ignore","pipe","pipe"]});
 let log="",ended=false,spawnError;
 for(const stream of [child.stdout,child.stderr])stream.on("data",b=>{log=(log+b.toString()).slice(-64000);});
 child.on("error",e=>{spawnError=e;ended=true;});child.on("exit",()=>{ended=true;});
 return {pid:child.pid,async ready(){
  for(let i=0;i<90&&!ended;i++){
   try{const r=await fetch(origin,{signal:AbortSignal.timeout(1000)});if(r.ok&&await r.text()==="READY")return;}catch{}
   await delay(1000);
  }
  throw spawnError||Error("LOCAL_WRITE_WORKER_NOT_READY");
 },async call(c,token="reviewer",headers={}){
  const r=await fetch(origin+"/console",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+token,"Content-Type":"application/json",...headers},
   body:JSON.stringify(c),signal:AbortSignal.timeout(25000),redirect:"error"});
  assert.equal(r.headers.get("cache-control"),"no-store");assert.equal(r.headers.get("access-control-allow-origin"),null);
  const raw=await r.text();assert(!raw.includes("proof_hash")&&!raw.includes("synthetic-assessment-only"));
  return {status:r.status,body:JSON.parse(raw)};
 },log:()=>log.replace(/postgres(?:ql)?:\/\/[^\s"']+/g,"[REDACTED_DSN]"),async stop(){
  if(child.pid&&!ended){try{process.kill(-child.pid,"SIGTERM");}catch{}}
  for(let i=0;i<30&&!ended;i++)await delay(100);
  if(child.pid){try{process.kill(-child.pid,"SIGKILL");}catch{}}
 }};
}
module.exports=async function exercise(t,{request,withdraw,receiptCount,db,server}){
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");assert.equal(process.env.PGHOST,"127.0.0.1");
 assert.equal((await db.query("select current_database() as db")).rows[0].db,"lcm_local_increment");
 let a,b,passed=0;
 const ref=(r,action,extra={})=>({page:"received",id:r.id,mandate:r.mandate,action,...extra});
 const write=(r,attempt,decision="approve",reasonCode="verified_content")=>ref(r,"write",{attempt,decision,reasonCode});
 const success=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const blocked=r=>assert.equal(r.status,409);
 const uncertain=r=>{blocked(r);assert.deepEqual(r.body,{error:"MUTATION_UNCONFIRMED",mayRetry:false});};
 const checkState=async(w,r,state,attempt)=>{
  const x=success(await w.call(ref(r,"status"))).checkpoint;
  assert.deepEqual(x,{state,...(attempt?{attempt}:{}),mayRetry:false});
 };
 const reserve=async(w,r,attempt=randomUUID())=>{
  const v=success(await w.call(ref(r,"open")));
  assert.equal(v.checkpoint.state,"not_observed");
  assert.deepEqual(success(await w.call(ref(r,"save",{attempt,binding:v.view.binding}))),{saved:true});return attempt;
 };
 const counts=async(r,n)=>{
  assert.equal(await receiptCount(r.id),n);
  assert.equal((await db.query("select count(*)::int as n from lcm_review_queue.receipts where submission_id=$1",[r.id])).rows[0].n,n);
 };
 try{
  a=start("a");await a.ready();b=start("b");await b.ready();assert.notEqual(a.pid,b.pid);
  await t.test("03G.6Z independent workerd processes race reservations and decisions",async()=>{
   const r=await request(),v=success(await a.call(ref(r,"open"))).view,one=randomUUID(),two=randomUUID();
   const saves=await Promise.all([a.call(ref(r,"save",{attempt:one,binding:v.binding})),b.call(ref(r,"save",{attempt:two,binding:v.binding}))]);
   assert.equal(saves.filter(x=>x.status===200).length,1);assert.equal(saves.filter(x=>x.status===409).length,1);
   const attempt=saves[0].status===200?one:two;
   await checkState(a,r,"reserved",attempt);await checkState(b,r,"reserved",attempt);
   const outcomes=await Promise.all([a.call(write(r,attempt)),b.call(write(r,attempt,"reject","invalid_content"))]);
   assert.equal(outcomes.filter(x=>x.status===200).length,1);assert.equal(outcomes.filter(x=>x.status===409).length,1);
   const winner=outcomes.find(x=>x.status===200).body.result;
   await checkState(b,r,"recorded",attempt);
   const proof=success(await a.call(ref(r,"read",{attempt}))).result;
   assert.equal(proof.state,"confirmed");assert.equal(proof.decisionId,winner.decisionId);assert.equal(proof.decision,winner.decision);
   await counts(r,1);uncertain(await a.call(write(r,attempt)));await withdraw(r);passed++;
  });
  await t.test("03G.6Z reservation commit acknowledgement lost; other Worker observes the reservation",async()=>{
   const r=await request(),attempt=id(8001),v=success(await a.call(ref(r,"open"))).view;
   uncertain(await b.call(ref(r,"save",{attempt,binding:v.binding})));
   await checkState(a,r,"reserved",attempt);await counts(r,0);
   uncertain(await a.call(ref(r,"save",{attempt:randomUUID(),binding:v.binding})));
   // This is the first explicit decision, not a replay of a write.
   success(await a.call(write(r,attempt,"return","changes_required")));await counts(r,1);
   assert.equal(success(await b.call(ref(r,"read",{attempt}))).result.decision,"return");await withdraw(r);passed++;
  });
  await t.test("03G.6Z claim commit acknowledgement lost; no decision and no further write",async()=>{
   const r=await request(),attempt=await reserve(a,r,id(8002));
   uncertain(await b.call(write(r,attempt)));await checkState(a,r,"claimed",attempt);await counts(r,0);
   uncertain(await a.call(write(r,attempt)));assert.deepEqual(success(await a.call(ref(r,"read",{attempt}))).result,{state:"not_visible",mayRetry:false});
   await counts(r,0);await withdraw(r);passed++;
  });
  await t.test("03G.6Z record commit acknowledgement lost; another Worker retrieves exactly one receipt",async()=>{
   const r=await request(true),attempt=await reserve(a,r,id(8003));
   uncertain(await b.call(write(r,attempt)));await checkState(a,r,"recorded",attempt);await counts(r,1);
   const proof=success(await a.call(ref(r,"read",{attempt}))).result;assert.equal(proof.state,"confirmed");assert.equal(proof.attempt,attempt);
   uncertain(await a.call(write(r,attempt)));await counts(r,1);await withdraw(r);passed++;
  });
  await t.test("03G.6Z rollback of record retains claim and blocks another instance",async()=>{
   const r=await request(),attempt=await reserve(a,r,id(8004));
   uncertain(await b.call(write(r,attempt)));await checkState(a,r,"claimed",attempt);await counts(r,0);
   uncertain(await a.call(write(r,attempt)));assert.deepEqual(success(await a.call(ref(r,"read",{attempt}))).result,{state:"not_visible",mayRetry:false});
   await counts(r,0);await withdraw(r);passed++;
  });
  await t.test("03G.6Z origin, scope, revision binding and live session protections apply to mutation",async()=>{
   const r=await request(),v=success(await a.call(ref(r,"open"))).view,attempt=randomUUID();
   const save=ref(r,"save",{attempt,binding:v.binding});
   assert.equal((await a.call(save,"reviewer",{Origin:"https://external.invalid"})).status,403);
   assert.equal((await a.call({...save,role:"issuer"})).status,400);
   uncertain(await a.call(save,"author"));uncertain(await a.call({...save,binding:"b".repeat(64)}));
   await checkState(a,r,"not_observed");
   success(await a.call(save));
   const reviewer=(await server.participants()).reviewer;
   await db.query("update auth.sessions set aal='aal1' where id=$1",[reviewer.sessionId]);
   try{uncertain(await b.call(write(r,attempt)));}finally{await db.query("update auth.sessions set aal='aal2' where id=$1",[reviewer.sessionId]);}
   await checkState(a,r,"reserved",attempt);await counts(r,0);
   await withdraw(r);uncertain(await b.call(write(r,attempt)));blocked(await a.call(ref(r,"status")));await counts(r,0);passed++;
  });
  assert.equal(passed,6,"all six write scenarios must pass");
  // Fixed fault markers are independent evidence that the intended boundaries were reached.
  for(const marker of ["lost acknowledgement reserve_distributed","lost acknowledgement claim_distributed","lost acknowledgement record_distributed","rollback before record_distributed"])
   assert(b.log().includes(marker),marker);
  console.log("WORKER_PG_WRITES_OK: two local workerd processes, exclusive reservation and claim, lost commits, rollback, receipt recovery, revocation");
 }finally{
  if(a&&b)console.log("03G.6Z fixture diagnostics:",a.log().slice(-4000),b.log().slice(-8000));
  await Promise.all([a?.stop(),b?.stop()]);
 }
};
