"use strict";
const {isAbsolute, join} = require("node:path");
const {mkdirSync,lstatSync} = require("node:fs");

function unavailable() { throw Error("JOURNAL_UNAVAILABLE"); }

// Only a trusted local harness selects the private directory. No network or hosted DB.
function openLocalJournal(directory,providers) {
  let db;
  try {
    if (!isAbsolute(directory)) unavailable();
    mkdirSync(directory,{recursive:true,mode:0o700});
    const info=lstatSync(directory);
    if (!info.isDirectory() || (process.platform!=="win32" &&
        (info.uid!==process.getuid() || (info.mode & 0o077)))) unavailable();
    const file=join(directory,providers?"governed.sqlite":"simulation.sqlite");
    const existing=lstatSync(file,{throwIfNoEntry:false});
    if (existing && (!existing.isFile() || existing.nlink!==1)) unavailable();
    const {DatabaseSync}=require("node:sqlite");
    db=new DatabaseSync(file);
    db.exec("PRAGMA busy_timeout=3000");
    if(providers){
      // New journals are pinned on first use. Never retarget an already scoped journal.
      const {repository}=require("./simulation-scope.cjs");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.exec("CREATE TABLE IF NOT EXISTS simulation_scope_v1(singleton INTEGER PRIMARY KEY CHECK(singleton=1), repository TEXT NOT NULL) STRICT");
        db.prepare("INSERT INTO simulation_scope_v1 VALUES(1,?) ON CONFLICT DO NOTHING").run(repository);
        if(db.prepare("SELECT repository FROM simulation_scope_v1 WHERE singleton=1").get()?.repository!==repository)unavailable();
        db.exec("COMMIT");
      }catch(e){db.exec("ROLLBACK");throw e;}
    }
    db.exec(`
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS simulation_events_v1 (
        digest TEXT NOT NULL CHECK(length(digest)=64),
        seq INTEGER NOT NULL CHECK(seq>=0),
        stage TEXT NOT NULL,
        recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(digest,seq),
        UNIQUE(digest,stage),
        CHECK((seq=0)=(stage='reserved'))
      ) STRICT;
    `);
    const policy=providers && require("./simulation-governance.cjs").createGovernance(db,providers,file);
    const control=require("./simulation-reconciliation.cjs").createControl(db,directory,policy);
    // The unique insert and owner metadata commit together.
    // No read-before-write check, lease expiry or automatic replay.
    const reserve=db.prepare(`INSERT INTO simulation_events_v1(digest,seq,stage)
      VALUES (?,0,'reserved') ON CONFLICT(digest,seq) DO NOTHING`);
    const append=db.prepare(`INSERT INTO simulation_events_v1(digest,seq,stage)
      VALUES (?,?,?)`);
    const history=db.prepare(`SELECT stage FROM simulation_events_v1
      WHERE digest=? ORDER BY seq`);
    function safe(fn) {
      if (!db) unavailable();
      try { return fn(); } catch { unavailable(); }
    }
    return Object.freeze({
      governance:policy?.api,
      eligible:(g,owned)=>safe(()=>!policy || (!!policy.eligible(g) && (!owned || policy.ongoing(g.digest)))),
      reserve:(digest,userId,g)=>safe(()=>control.reserve(reserve,digest,userId,g)),
      release:digest=>safe(()=>control.release(digest)),
      reviewView:(digest,userId)=>safe(()=>control.reviewView(digest,userId)),
      inspect:digest=>safe(()=>control.inspect(digest)),
      pending:()=>safe(()=>control.pending()),
      decide:(...args)=>safe(()=>control.decide(...args)),
      append:(digest,seq,stage)=>safe(()=>{
        const write=()=>append.run(digest,seq,stage).changes===1;
        if (!policy || stage.startsWith("reconciliation_required_")) return write();
        return policy.transaction(()=>policy.ongoing(digest) && write());
      }),
      history:digest=>safe(()=>history.all(digest).map(row=>row.stage)),
      close() { if (control.busy()) unavailable(); if (db) { safe(()=>db.close()); db=null; } }
    });
  } catch {
    try { db?.close(); } catch {}
    unavailable();
  }
}
module.exports={openLocalJournal};
