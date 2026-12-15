"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const local=(user)=>({connectionString:"postgres://"+user+":fixture-only@127.0.0.1:5432/lcm_local_increment"});
const bindings={queue:local("lcm_queue_login"),receipt:local("lcm_receipt_login"),assessment:local("lcm_assessment_login")};
test("03G.6Y connection factory refuses hosted destinations, role swaps and connection overrides",async()=>{
 const {createWorkerPgAdapters}=await import("../tools/content-review/distributed-checkpoint/worker-pg.mjs");
 let calls=0;class Client{constructor(){calls++;}}
 for(const x of [
  {mode:"production",bindings},{mode:"local-test",bindings:{...bindings,queue:bindings.assessment}},
  {mode:"local-test",bindings:{...bindings,receipt:{connectionString:bindings.receipt.connectionString.replace("127.0.0.1","example.invalid")}}},
  {mode:"local-test",bindings:{...bindings,queue:{connectionString:bindings.queue.connectionString+"?user=postgres"}}},
  {mode:"local-test",bindings:{...bindings,queue:{connectionString:bindings.queue.connectionString.replace("lcm_local_increment","postgres")}}}
 ])assert.throws(()=>createWorkerPgAdapters({...x,Client}),/^Error: WORKER_PG_UNAVAILABLE$/);
 assert.equal(calls,0);
});
test("03G.6Y every transaction gets an independent client; release closes once",async()=>{
 const {createWorkerPgAdapters}=await import("../tools/content-review/distributed-checkpoint/worker-pg.mjs");
 const clients=[];
 class Client{
  constructor(options){this.options=options;this.connects=0;this.ends=0;clients.push(this);}
  on(){} async connect(){this.connects++;}
  async query(sql,args){return {sql,args};}
  async end(){this.ends++;}
 }
 const pools=createWorkerPgAdapters({mode:"local-test",bindings,Client});
 const a=await pools.queue.connect(),b=await pools.queue.connect(),c=await pools.receipt.connect(),d=await pools.assessment.connect();
 assert.equal(clients.length,4);assert.notEqual(clients[0],clients[1]);
 assert.deepEqual(clients.map(x=>new URL(x.options.connectionString).username),["lcm_queue_login","lcm_queue_login","lcm_receipt_login","lcm_assessment_login"]);
 assert.deepEqual(await a.query("select $1",[1]),{sql:"select $1",args:[1]});
 await Promise.all([a.release(),a.release(),b.release(true),c.release(),d.release()]);
 assert(clients.every(x=>x.connects===1&&x.ends===1));
 await assert.rejects(a.query("select 1"),/WORKER_PG_UNAVAILABLE/);
});
test("03G.6Y failed connect or query never exposes provider diagnostics or retries",async()=>{
 const {createWorkerPgAdapters}=await import("../tools/content-review/distributed-checkpoint/worker-pg.mjs");
 let starts=0,ends=0,queries=0,fail=true;
 class Client{on(){}async connect(){starts++;if(fail)throw Error("PRIVATE_DSN");}async query(){queries++;throw Error("PRIVATE_SQL");}async end(){ends++;}}
 const p=createWorkerPgAdapters({mode:"local-test",bindings,Client});
 await assert.rejects(p.queue.connect(),/^Error: WORKER_PG_UNAVAILABLE$/);
 assert.equal(starts,1);assert.equal(ends,1);
 fail=false;const c=await p.receipt.connect();
 await assert.rejects(c.query("select 1"),/^Error: WORKER_PG_UNAVAILABLE$/);
 await c.release(true);assert.equal(starts,2);assert.equal(queries,1);assert.equal(ends,2);
});

test("03G.6Y local Hyperdrive synthetic aliases preserve role and database fences",async()=>{
 const {createWorkerPgAdapters}=await import("../tools/content-review/distributed-checkpoint/worker-pg.mjs");
 const synthetic=(user,n)=>{
  const host=n.repeat(32)+".hyperdrive.local",password="fixture-only";
  return {host,port:5432,user,database:"lcm_local_increment",password,
   connectionString:"postgresql://"+user+":"+password+"@"+host+":5432/lcm_local_increment?sslmode=disable"};
 };
 const local={queue:synthetic("lcm_queue_login","a"),receipt:synthetic("lcm_receipt_login","b"),assessment:synthetic("lcm_assessment_login","c")};
 const clients=[];class Client{constructor(o){clients.push(o);}on(){}async connect(){}async end(){}}
 const p=createWorkerPgAdapters({mode:"local-test",bindings:local,Client});
 for(const k of Object.keys(local)){const c=await p[k].connect();await c.release();}
 assert.equal(clients.length,3);
 for(const x of [{...local.queue,host:"wrong.hyperdrive.local"},{...local.queue,user:"postgres"},{...local.queue,port:6432},
  {...local.queue,database:"postgres"},{...local.queue,password:"other"},{...local.queue,connectionString:local.queue.connectionString+"&user=postgres"},
  {...local.queue,connectionString:local.queue.connectionString.replace("sslmode=disable","sslmode=require")},
  {...local.queue,connectionString:local.queue.connectionString.replace(".hyperdrive.local",".example.invalid")}])
  assert.throws(()=>createWorkerPgAdapters({mode:"local-test",bindings:{...local,queue:x},Client}),/^Error: WORKER_PG_UNAVAILABLE$/);
 assert.equal(clients.length,3);
});
