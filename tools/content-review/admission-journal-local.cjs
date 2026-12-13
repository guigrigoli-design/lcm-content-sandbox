"use strict";
const {DatabaseSync}=require("node:sqlite");
const {lstatSync}=require("node:fs");
const {join,isAbsolute}=require("node:path");
const {createHash}=require("node:crypto");
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const files=Object.freeze(["data_ic.json","data_researchers.json"]);
const fail=code=>{throw Error(code);};

// Only the disposable rehearsal uses this journal. Full synthetic documents live
// in temporary memory. The durable ledger contains fingerprints and outcomes.
function openJournal(directory){
  if(!isAbsolute(directory))fail("LOCAL_ONLY");
  const dir=lstatSync(directory),file=join(directory,"admission.sqlite");
  const existing=lstatSync(file,{throwIfNoEntry:false});
  if(!dir.isDirectory()||(process.platform!=="win32"&&(dir.uid!==process.getuid()||(dir.mode&0o077)))||
    (existing&&(!existing.isFile()||existing.nlink!==1)))fail("LOCAL_ONLY");
  const activity=join(directory,"admission-activity.sqlite");
  const marker=lstatSync(activity,{throwIfNoEntry:false});
  if(marker&&(!marker.isFile()||marker.nlink!==1))fail("LOCAL_ONLY");
  const db=new DatabaseSync(file);
  try{
    db.exec(`
      PRAGMA busy_timeout=3000;
      PRAGMA synchronous=FULL;
      PRAGMA foreign_keys=ON;
      PRAGMA temp_store=MEMORY;
      CREATE TEMP TABLE staged(path TEXT PRIMARY KEY, content TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS transfers(
        digest TEXT PRIMARY KEY, base TEXT UNIQUE NOT NULL, executor TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('reserved','failed','completed')),
        started TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, finished TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS receipts(
        digest TEXT REFERENCES transfers(digest), path TEXT NOT NULL, fingerprint TEXT NOT NULL,
        PRIMARY KEY(digest,path)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS checks(
        digest TEXT PRIMARY KEY REFERENCES transfers(digest), snapshot TEXT NOT NULL,
        reason TEXT NOT NULL, actor TEXT NOT NULL, recorded TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) STRICT;
    `);
  }catch{db.close();fail("JOURNAL_UNAVAILABLE");}
  function transaction(fn){
    db.exec("BEGIN IMMEDIATE");
    try{const result=fn();db.exec("COMMIT");return result;}
    catch(e){if(db.isTransaction)db.exec("ROLLBACK");throw e;}
  }
  const transfer=db.prepare("SELECT * FROM transfers WHERE digest=?");
  const receipts=db.prepare("SELECT path,fingerprint FROM receipts WHERE digest=? ORDER BY path");
  const check=db.prepare("SELECT * FROM checks WHERE digest=?");
  const reasons={completed:"PAIR_CONFIRMED",failed:"FAILURE_CONFIRMED",interrupted:"INTERRUPTION_CONFIRMED"};
  function inspect(plan){
    const {digest,baseSha,prints}=plan,row=transfer.get(digest);
    if(!row){
      if(db.prepare("SELECT 1 FROM transfers WHERE base=?").get(baseSha))fail("BASE_RESERVED");
      return {status:"missing",files:0};
    }
    const rows=receipts.all(digest),review=check.get(digest);
    const complete=row.state==="completed";
    if(row.base!==baseSha||rows.length!==(complete?2:0)||
       rows.some((x,i)=>x.path!==files[i]||x.fingerprint!==prints[i])||
       (row.state==="reserved")!==(row.finished===null))fail("INCONSISTENT_PAIR");
    // Do not classify a live reservation as interrupted between the two commits.
    // A separate connection cannot acquire this lock while the owner is active.
    if(row.state==="reserved"&&!review){
      const probe=new DatabaseSync(activity);
      try{probe.exec("BEGIN IMMEDIATE");}catch{fail("BUSY");}finally{probe.close();}
    }
    const outcome=row.state==="reserved"?"interrupted":row.state;
    const snapshot=hash([row,rows]),reason=reasons[outcome];
    if(review&&(review.snapshot!==snapshot||review.reason!==reason||review.actor===row.executor))fail("INVALID_CHECK");
    return {status:review?"reviewed":outcome,outcome,snapshot,reason,files:rows.length,executor:row.executor};
  }
  function apply(plan,userId,proposed){
    const lock=new DatabaseSync(activity);
    try{
      lock.exec("PRAGMA busy_timeout=3000; BEGIN IMMEDIATE");
      return applyLocked(plan,userId,proposed);
    }finally{lock.close();}
  }
  function applyLocked(plan,userId,proposed){
    const {digest,baseSha,prints}=plan;
    // A reservation consumes this entire base, including after failure or process exit.
    transaction(()=>{
      const result=db.prepare("INSERT INTO transfers(digest,base,executor,state) VALUES (?,?,?,'reserved') ON CONFLICT DO NOTHING")
        .run(digest,baseSha,hash(userId));
      if(!result.changes)fail("BASE_RESERVED");
    });
    try{
      return transaction(()=>{
        // A reconciliation that won the lock first fences off late completion.
        if(check.get(digest)||transfer.get(digest)?.state!=="reserved")fail("RESERVATION_LOST");
        for(const [i,path] of files.entries()){
          db.prepare("INSERT INTO staged VALUES (?,?)").run(path,JSON.stringify(proposed[path]));
          const content=JSON.parse(db.prepare("SELECT content FROM staged WHERE path=?").get(path).content);
          const fingerprint=hash(content);
          if(fingerprint!==prints[i])fail("INCONSISTENT_PAIR");
          db.prepare("INSERT INTO receipts VALUES (?,?,?)").run(digest,path,fingerprint);
        }
        db.exec("DELETE FROM staged");
        db.prepare("UPDATE transfers SET state='completed',finished=CURRENT_TIMESTAMP WHERE digest=?").run(digest);
        return inspect(plan);
      });
    }catch{
      transaction(()=>{
        if(!check.get(digest))db.prepare("UPDATE transfers SET state='failed',finished=CURRENT_TIMESTAMP WHERE digest=? AND state='reserved'").run(digest);
      });
      fail("PAIR_NOT_CONFIRMED");
    }
  }
  function reconcile(plan,userId,snapshot,reason){
    return transaction(()=>{
      const view=inspect(plan);
      if(!view.outcome||view.status==="reviewed"||view.executor===hash(userId)||
        view.snapshot!==snapshot||view.reason!==reason)fail("REVIEW_BLOCKED");
      db.prepare("INSERT INTO checks(digest,snapshot,reason,actor) VALUES (?,?,?,?)")
        .run(plan.digest,snapshot,reason,hash(userId));
      return inspect(plan);
    });
  }
  return {apply,inspect:plan=>transaction(()=>inspect(plan)),reconcile,close(){if(db.isOpen)db.close();}};
}
module.exports={openJournal,hash,files};
