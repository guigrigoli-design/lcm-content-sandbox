"use strict";
// Fixture only. Two separate local durability domains; no network or external credentials.
const {DatabaseSync}=require("node:sqlite");
const {createHash}=require("node:crypto");
const {resolve,join}=require("node:path");
const {isDeepStrictEqual:equal}=require("node:util");
const {statSync}=require("node:fs");
const stages=["merge","upload","promote","rollback"];
const scope="LOCAL_SYNTHETIC_ONLY";
const plan=Object.freeze({scope,release:"fixture-03g18i",base:"baseline-v1",candidate:"candidate-v2",proposal:"synthetic-only"});
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const key=stage=>hash([plan,stage]);
const expected=(stage)=>({scope,release:plan.release,stage,key:key(stage),before:stage==="rollback"?plan.candidate:plan.base,after:stage==="promote"?plan.candidate:plan.base,fingerprint:hash([plan,stage,"fixture-evidence"])});
const die=code=>{throw Error(code)};
const read=(db,sql,...p)=>db.prepare(sql).get(...p);
function dbOpen(path){
 const db=new DatabaseSync(path);
 db.exec("PRAGMA busy_timeout=8000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;");
 return db;
}
function tx(db,fn){db.exec("BEGIN IMMEDIATE");try{const result=fn();db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}
function open(dir){
 // The adapter has no caller-selectable repository, Worker, target or token.
 if(!statSync(dir).isDirectory())die("FIXTURE_DIRECTORY_REQUIRED");
 dir=resolve(dir);
 const j=dbOpen(join(dir,"journal.sqlite")), r=dbOpen(join(dir,"provider.sqlite"));
 j.exec(`CREATE TABLE IF NOT EXISTS operations(stage TEXT PRIMARY KEY, ordinal INTEGER UNIQUE, k TEXT UNIQUE NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','confirmed')), proof TEXT);
 CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, stage TEXT, event TEXT, UNIQUE(stage,event));
 CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'append only'); END;
 CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'append only'); END;`);
 r.exec(`CREATE TABLE IF NOT EXISTS traffic(id INTEGER PRIMARY KEY CHECK(id=1), marker TEXT NOT NULL);
 INSERT OR IGNORE INTO traffic VALUES(1,'baseline-v1');
 CREATE TABLE IF NOT EXISTS effects(stage TEXT PRIMARY KEY, ordinal INTEGER UNIQUE, k TEXT UNIQUE NOT NULL, proof TEXT NOT NULL);`);
 function intent(stage){
  const n=stages.indexOf(stage);if(n<0)die("UNKNOWN_STAGE");
  return tx(j,()=>{
   for(const s of stages.slice(0,n)){const prev=read(j,"SELECT * FROM operations WHERE stage=?",s);if(prev?.state!=="confirmed"||prev.k!==key(s)||prev.proof!==JSON.stringify(expected(s)))die("PREDECESSOR_NOT_CONFIRMED");}
   const current=read(j,"SELECT * FROM operations WHERE stage=?",stage);
   if(current){if(current.k!==key(stage)||current.ordinal!==n)die("INTENT_MISMATCH");return current;}
   j.prepare("INSERT INTO operations VALUES(?,?,?,'pending',NULL)").run(stage,n,key(stage));
   j.prepare("INSERT INTO events(stage,event) VALUES(?,'intent')").run(stage);
   return read(j,"SELECT * FROM operations WHERE stage=?",stage);
  });
 }
 function assertProof(row,stage){
  if(!row||row.k!==key(stage)||row.ordinal!==stages.indexOf(stage)||row.proof!==JSON.stringify(expected(stage)))die("PROVIDER_EVIDENCE_MISMATCH");
  return JSON.parse(row.proof);
 }
 // Strong guarantee deliberately provided by fixture provider, NOT assumed for GitHub or Cloudflare.
 function effect(stage){
  const n=stages.indexOf(stage);
  return tx(r,()=>{
   const existing=read(r,"SELECT * FROM effects WHERE stage=?",stage);
   if(existing)return assertProof(existing,stage);
   for(const s of stages.slice(0,n))assertProof(read(r,"SELECT * FROM effects WHERE stage=?",s),s);
   const proof=expected(stage);
   if(read(r,"SELECT marker FROM traffic WHERE id=1").marker!==proof.before)die("PROVIDER_TRAFFIC_DRIFT");
   if(read(r,"SELECT COUNT(*) AS c FROM effects").c!==n)die("PROVIDER_SEQUENCE_DRIFT");
   r.prepare("INSERT INTO effects VALUES(?,?,?,?)").run(stage,n,key(stage),JSON.stringify(proof));
   r.prepare("UPDATE traffic SET marker=? WHERE id=1").run(proof.after);
   return proof;
  });
 }
 function observe(stage){
  // Read-only reconciliation. Verify ordinal, exact key, bytes, and traffic at the latest stage.
  // Consistent provider snapshot: no mixed observations under concurrent deliveries.
  r.exec("BEGIN");
  try{
   const rows=r.prepare("SELECT * FROM effects ORDER BY ordinal").all();
   for(let i=0;i<rows.length;i++){if(rows[i].stage!==stages[i])die("PROVIDER_SEQUENCE_DRIFT");assertProof(rows[i],stages[i]);}
   const marker=read(r,"SELECT marker FROM traffic WHERE id=1").marker;
   const latest=rows.length?expected(rows.at(-1).stage).after:plan.base;
   if(marker!==latest)die("PROVIDER_TRAFFIC_DRIFT");
   const found=rows.find(x=>x.stage===stage);
   const proof=found?assertProof(found,stage):null;
   r.exec("COMMIT");return proof;
  }catch(e){r.exec("ROLLBACK");throw e;}
 }
 function confirm(stage,proof){
  if(!equal(proof,expected(stage)))die("CONFIRMATION_MISMATCH");
  return tx(j,()=>{
   const row=read(j,"SELECT * FROM operations WHERE stage=?",stage);
   if(!row||row.k!==key(stage))die("INTENT_MISMATCH");
   if(row.state==="confirmed"){if(row.proof!==JSON.stringify(proof))die("RECEIPT_MISMATCH");return "already_confirmed";}
   j.prepare("UPDATE operations SET state='confirmed',proof=? WHERE stage=? AND state='pending'").run(JSON.stringify(proof),stage);
   j.prepare("INSERT INTO events(stage,event) VALUES(?,'confirmed')").run(stage);
   return "confirmed";
  });
 }
 function run(stage,{fault,allowFixtureReplay=false}={}){
  const record=intent(stage);
  if(fault==="after-intent")process.exit(91);
  let proof=observe(stage);
  if(record.state==="confirmed"){
   if(!proof||record.proof!==JSON.stringify(proof))die("CONFIRMED_EFFECT_MISSING_OR_CHANGED");
   return {stage,state:"already_confirmed",scope,publication:"BLOCKED"};
  }
  if(!proof){
   // Only this fixture has durable server-enforced per-key idempotency. Never extrapolate to live adapters.
   if(!allowFixtureReplay)return {stage,state:"reconciliation_required",scope,publication:"BLOCKED"};
   effect(stage);
   if(fault==="after-effect")process.exit(92);
   proof=observe(stage);
  }
  if(fault==="after-readback")process.exit(93);
  return {stage,state:confirm(stage,proof),scope,publication:"BLOCKED"};
 }
 return {run,inspect(){return {operations:j.prepare("SELECT * FROM operations ORDER BY ordinal").all().map(x=>({...x})),events:j.prepare("SELECT stage,event FROM events ORDER BY seq").all().map(x=>({...x})),effects:r.prepare("SELECT * FROM effects ORDER BY ordinal").all().map(x=>({...x})),traffic:read(r,"SELECT marker FROM traffic WHERE id=1").marker,scope,publication:"BLOCKED"};},close(){j.close();r.close();}};
}
if(require.main===module){
 const [dir,stage,fault,replay]=process.argv.slice(2);let o;
 try{o=open(dir);console.log(JSON.stringify(o.run(stage,{fault,allowFixtureReplay:replay==="fixture-replay"})));}
 catch(e){console.error(e.message);process.exitCode=2;}finally{o?.close();}
}
module.exports={open,stages,expected};
