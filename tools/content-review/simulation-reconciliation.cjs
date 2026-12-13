"use strict";
const {createHash,randomUUID}=require("node:crypto");
const {join}=require("node:path");
const {lstatSync}=require("node:fs");
const {DatabaseSync}=require("node:sqlite");
const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const uuid=s=>typeof s==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
const digestOk=s=>typeof s==="string" && /^[0-9a-f]{64}$/.test(s);
const fail=code=>{throw Error(code);};
const order=["reserved","before_tree","after_tree","before_commit","after_commit",
  "before_ref","after_ref","before_pr","after_pr","completed"];
const failures=["","tree","tree","commit","commit","ref","ref","pr","pr","complete"];

function classify(rows) {
  if (!rows.length) return "missing";
  for (const [i,row] of rows.entries()) {
    if (row.seq!==i || i>=order.length) return "invalid";
    if (row.stage===order[i]) continue;
    if (i>0 && i===rows.length-1 &&
        (row.stage==="reconciliation_required_"+failures[i] ||
          (i===9 && row.stage==="reconciliation_required_pr"))) return "failed";
    return "invalid";
  }
  return rows.length===order.length?"completed":"interrupted";
}

// Independent SQLite locks never hold a write transaction on the event database
// across an await. The operating system releases the lock even after process exit.
function createControl(db,directory,policy) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS simulation_owners_v1(
      digest TEXT PRIMARY KEY, run TEXT UNIQUE NOT NULL, executor TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS simulation_reviews_v1(
      digest TEXT PRIMARY KEY, snapshot TEXT NOT NULL, reviewer TEXT NOT NULL,
      reason TEXT NOT NULL CHECK(reason IN ('INTERRUPTION_CONFIRMED','FAILURE_CONFIRMED')),
      recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
  `);
  const locks=new Map();
  const filename=run=>join(directory,"run-"+run+".sqlite");
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {const result=fn(); db.exec("COMMIT"); return result;}
    catch(e) {try {db.exec("ROLLBACK");} catch {} throw e;}
  }
  function reserve(insert,digest,userId,grant) {
    let lock;
    try {
      const ok=transaction(()=>{
        if (insert.run(digest).changes!==1) return false;
        if (policy && !policy.bind(grant)) fail("FORBIDDEN");
        const run=randomUUID();
        lock=new DatabaseSync(filename(run));
        lock.exec("CREATE TABLE marker(id TEXT PRIMARY KEY) STRICT");
        lock.prepare("INSERT INTO marker VALUES (?)").run(run);
        lock.exec("BEGIN IMMEDIATE");
        db.prepare("INSERT INTO simulation_owners_v1 VALUES (?,?,?)").run(digest,run,hash(userId));
        return true;
      });
      if (ok) locks.set(digest,lock);
      return ok;
    } catch(e) {lock?.close();throw e;}
  }
  function release(digest) {
    const lock=locks.get(digest);
    if (lock) {lock.close(); locks.delete(digest);}
  }
  function activity(run) {
    if (!uuid(run)) return "unknown";
    let probe;
    try {
      const file=filename(run),stat=lstatSync(file);
      if (!stat.isFile() || stat.nlink!==1) return "unknown";
      probe=new DatabaseSync(file);
      if (probe.prepare("SELECT id FROM marker").get()?.id!==run) return "unknown";
      try {probe.exec("BEGIN IMMEDIATE");}
      catch(e) {return e.errcode===5?"active":"unknown";}
      return "inactive";
    } catch {return "unknown";} finally {probe?.close();}
  }
  function inspect(digest,detail=false) {
    if (!digestOk(digest)) fail("INVALID_REQUEST");
    const rows=db.prepare("SELECT seq,stage,recorded_at FROM simulation_events_v1 WHERE digest=? ORDER BY seq").all(digest);
    const owner=db.prepare("SELECT run,executor FROM simulation_owners_v1 WHERE digest=?").get(digest);
    const review=db.prepare("SELECT snapshot,reason,recorded_at FROM simulation_reviews_v1 WHERE digest=?").get(digest);
    let status=classify(rows);
    if (status==="interrupted" || status==="failed") {
      const state=activity(owner?.run);
      if (state!=="inactive") status=state;
    }
    const snapshot=hash([digest,rows,owner,status]);
    if (review) status=review.snapshot===snapshot && ["failed","interrupted"].includes(status)?"reviewed":"invalid";
    return {...(detail?{stages:rows.map(r=>r.stage)}:{}),digest,status,snapshot,lastStage:status==="invalid"?null:rows.at(-1)?.stage??null,
      lastEffect:status==="invalid"?null:rows.findLast(r=>r.stage.startsWith("after_"))?.stage??null,
      reason:review?.reason??null,reviewedAt:review?.recorded_at??null,replayAllowed:false};
  }
  function decide(digest,snapshot,userId,reason) {
    return transaction(()=>{
      const report=inspect(digest);
      const expected={failed:"FAILURE_CONFIRMED",interrupted:"INTERRUPTION_CONFIRMED"}[report.status];
      if (!expected || reason!==expected || report.snapshot!==snapshot) return false;
      const owner=db.prepare("SELECT executor FROM simulation_owners_v1 WHERE digest=?").get(digest);
      if (owner.executor===hash(userId)) return false;
      if (policy && !policy.reconcile(digest,userId)) return false;
      db.prepare("INSERT INTO simulation_reviews_v1(digest,snapshot,reviewer,reason) VALUES (?,?,?,?)")
        .run(digest,snapshot,hash(userId),reason);
      return true;
    });
  }
  function reviewView(digest,userId) {
    return transaction(()=>{
      const access=policy?.reviewAccess(digest,userId);
      if(!access)return null;
      const report=inspect(digest,true);
      if(!["failed","interrupted","reviewed"].includes(report.status))return null;
      return {...report,...access};
    });
  }
  return {reserve,release,reviewView,inspect:digest=>transaction(()=>inspect(digest)),decide,
    pending:()=>db.prepare(`SELECT digest FROM simulation_events_v1
      EXCEPT SELECT digest FROM simulation_events_v1 WHERE stage='completed'
      EXCEPT SELECT digest FROM simulation_reviews_v1 ORDER BY digest`).all().map(r=>r.digest),
    busy:()=>locks.size>0};
}

function reviewService(local,{verifySession,authorize},reading=false) {
  return async function reconcile({digest,snapshot,reason,bearer},expected) {
    if (!digestOk(digest) || !digestOk(snapshot) || typeof bearer!=="string" || !bearer ||
        bearer.length>16384 || (!reading && !["INTERRUPTION_CONFIRMED","FAILURE_CONFIRMED"].includes(reason)))
      fail("INVALID_REQUEST");
    async function session() {
      let actor;
      try {actor=structuredClone(await verifySession(bearer));} catch {fail("PROVIDER_UNAVAILABLE");}
      if (!uuid(actor?.userId) || !uuid(actor.sessionId) || actor.role!=="administrator" ||
          actor.aal!=="aal2" || actor.active!==true || actor.sessionValid!==true) fail("FORBIDDEN");
      return actor;
    }
    if (typeof authorize!=="function") fail("FORBIDDEN");
    const actor=await session();
    const grant=Object.freeze({action:reading?"inspectReconciliation":"reconcile",digest,snapshot,reason,userId:actor.userId,sessionId:actor.sessionId});
    let allowed;
    try {allowed=await authorize(grant);} catch {fail("PROVIDER_UNAVAILABLE");}
    if (allowed!==true) fail("FORBIDDEN");
    const now=await session();
    if (now.userId!==actor.userId || now.sessionId!==actor.sessionId) fail("FORBIDDEN");
    if(reading || expected!==undefined){
      const view=local.reviewView(digest,now.userId);
      if(!view || view.snapshot!==snapshot)fail("REVIEW_BLOCKED");
      const binding=hash([digest,snapshot,now.userId,now.sessionId,view.appointment,view.status]);
      if(reading)return {...view,binding};
      if(expected!==binding)fail("REVIEW_BLOCKED");
    }
    if (!local.decide(digest,snapshot,now.userId,reason)) fail("REVIEW_BLOCKED");
    return local.inspect(digest);
  };
}
module.exports={createControl,reviewService,classify};
