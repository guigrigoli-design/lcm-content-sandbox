"use strict";
const {createHash,randomUUID}=require("node:crypto");
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const uuid=x=>typeof x==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
const validDigest=x=>typeof x==="string" && /^[a-f0-9]{64}$/.test(x);
const {allowed}=require("./editorial-catalogs.cjs");
const paths=["data_news.json","data_events.json"];
const roles=["approve","simulate","reconcile"];
const fail=code=>{throw Error(code);};
function fingerprint({id,digest,path,authorId,reviewerId,decisionId,review}) {
  return hash([id,digest,path,authorId,reviewerId,decisionId,review]);
}

// Link the exact confirmation and the original assignment to the reserved operation.
// An unkeyed fingerprint detects inconsistencies, not deliberate database rewrites.
function evidenceReader(db) {
  const lookup=db.prepare(`SELECT e.binding,e.seal,c.confirmed,c.appointment,a.digest,a.path,
    a.author,a.reviewer,a.executor,a.approval,a.execution FROM approval_evidence_v1 e
    JOIN confirmations c ON c.binding=e.binding JOIN assignments a ON a.digest=e.digest
    WHERE e.digest=?`);
  return digest=>{
    const row=lookup.get(digest);
    if (!row || row.appointment!==row.approval || !validDigest(row.binding)) return false;
    const {binding,confirmed,path,author,reviewer,executor,approval,execution}=row;
    return row.seal===hash([digest,binding,confirmed,path,author,reviewer,executor,approval,execution]);
  };
}

function createGovernance(db,{verifySession,authorizeGovernance,readProposal,clock=Date.now,readRetentionPolicy},file) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS appointments(
      id TEXT PRIMARY KEY, subject TEXT NOT NULL, role TEXT NOT NULL, path TEXT NOT NULL,
      starts INTEGER NOT NULL, ends INTEGER NOT NULL, issuer TEXT NOT NULL, issued INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS revocations(
      id TEXT PRIMARY KEY REFERENCES appointments(id), issuer TEXT NOT NULL, revoked INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS confirmations(
      binding TEXT PRIMARY KEY, appointment TEXT NOT NULL REFERENCES appointments(id), confirmed INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS assignments(
      digest TEXT PRIMARY KEY, path TEXT NOT NULL, author TEXT NOT NULL, reviewer TEXT NOT NULL,
      executor TEXT NOT NULL, approval TEXT NOT NULL, execution TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS approval_evidence_v1(
      digest TEXT PRIMARY KEY REFERENCES assignments(digest),
      binding TEXT NOT NULL REFERENCES confirmations(binding), seal TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS reconciliation_assignments(
      digest TEXT PRIMARY KEY, appointment TEXT NOT NULL REFERENCES appointments(id)
    ) STRICT;
  `);
  const evidenceValid=evidenceReader(db);
  const active=db.prepare(`SELECT a.id FROM appointments a LEFT JOIN revocations r USING(id)
    WHERE r.id IS NULL AND subject=? AND role=? AND path=? AND starts<=? AND ends>?`);
  function now() {
    const t=clock();
    if (!Number.isSafeInteger(t) || t<0) fail("INVALID_TIME");
    return t;
  }
  function current(subject,role,path,t) {return active.get(subject,role,path,t,t)?.id;}
  function transaction(fn) {
    try {
      db.exec("BEGIN IMMEDIATE");
      try {const value=fn(now());db.exec("COMMIT");return value;}
      catch(e) {db.exec("ROLLBACK");throw e;}
    } catch(e) {
      if (["CONFLICT","FORBIDDEN"].includes(e.message)) throw e;
      fail("GOVERNANCE_UNAVAILABLE");
    }
  }
  async function trusted(fn,arg) {
    if (typeof fn!=="function") fail("FORBIDDEN");
    try {return structuredClone(await fn(arg));} catch {fail("PROVIDER_UNAVAILABLE");}
  }
  async function session(bearer) {
    if (typeof bearer!=="string" || !bearer || bearer.length>16384) fail("INVALID_REQUEST");
    const a=await trusted(verifySession,bearer);
    if (!uuid(a?.userId) || !uuid(a.sessionId) || a.role!=="administrator" ||
        a.aal!=="aal2" || a.active!==true || a.sessionValid!==true) fail("FORBIDDEN");
    return {userId:a.userId,sessionId:a.sessionId};
  }
  async function permit(bearer,grant,expected) {
    const actor=await session(bearer);
    if (expected && (actor.userId!==expected.userId || actor.sessionId!==expected.sessionId)) fail("FORBIDDEN");
    if (await trusted(authorizeGovernance,Object.freeze({...grant,...actor}))!==true) fail("FORBIDDEN");
    const again=await session(bearer);
    if (actor.userId!==again.userId || actor.sessionId!==again.sessionId) fail("FORBIDDEN");
    return actor.userId;
  }
  async function appoint({bearer,subjectId,role,path,starts,ends},expected) {
    if (!uuid(subjectId) || !roles.includes(role) || !allowed(path,role) ||
        !Number.isSafeInteger(starts) || !Number.isSafeInteger(ends) || starts<0 || starts>=ends)
      fail("INVALID_REQUEST");
    const issuer=await permit(bearer,{action:"appoint",subjectId,role,path,starts,ends},expected);
    if (issuer===subjectId) fail("FORBIDDEN");
    return transaction(t=>{
      if (ends<=t) fail("CONFLICT");
      const subject=hash(subjectId),id=randomUUID();
      if (db.prepare(`SELECT 1 FROM appointments a LEFT JOIN revocations r USING(id)
          WHERE r.id IS NULL AND subject=? AND (?=1 OR role=?) AND path=? AND starts<? AND ends>?`)
          .get(subject,expected?1:0,role,path,ends,starts)) fail("CONFLICT");
      db.prepare("INSERT INTO appointments VALUES (?,?,?,?,?,?,?,?)")
        .run(id,subject,role,path,starts,ends,hash(issuer),t);
      return id;
    });
  }
  async function revoke({bearer,id},expected) {
    if (!uuid(id)) fail("INVALID_REQUEST");
    const issuer=await permit(bearer,{action:"revoke",id},expected);
    return transaction(t=>{
      const result=db.prepare(`INSERT INTO revocations SELECT id,?,? FROM appointments
        WHERE id=? AND NOT EXISTS (SELECT 1 FROM revocations WHERE id=?)`).run(hash(issuer),t,id,id);
      if (!result.changes) fail("CONFLICT");
      return true;
    });
  }
  async function audit({bearer},expected) {
    await permit(bearer,{action:"audit"},expected);
    return transaction(()=>db.prepare(`SELECT a.*,r.issuer AS revoked_by,r.revoked FROM appointments a
      LEFT JOIN revocations r USING(id) ORDER BY a.issued,a.rowid`).all());
  }
  // Attest an existing decision from a trusted proposal source. Never approve client content.
  async function confirmApproval({bearer,id,digest}) {
    if (!uuid(id) || !validDigest(digest)) fail("INVALID_REQUEST");
    const p=await trusted(readProposal,id);
    if (p?.id!==id || !uuid(p.authorId) || !uuid(p.reviewerId) || !uuid(p.decisionId) ||
        p.authorId===p.reviewerId || p.status!=="approved" || p.approvedDigest!==digest ||
        !paths.includes(p.path) || typeof p.content!=="string" || Buffer.byteLength(p.content)>262144 ||
        typeof p.baseSha!=="string" || !/^[0-9a-f]{40}$/.test(p.baseSha) ||
        hash({path:p.path,baseSha:p.baseSha,content:p.content})!==digest) fail("INVALID_APPROVAL");
    const binding=fingerprint({...p,digest});
    const actor=await permit(bearer,{action:"confirmApproval",id,digest,review:p.review,path:p.path,decisionId:p.decisionId});
    if (actor!==p.reviewerId) fail("FORBIDDEN");
    return transaction(t=>{
      const appointment=current(hash(actor),"approve",p.path,t);
      if (!appointment) fail("FORBIDDEN");
      if (!db.prepare("INSERT INTO confirmations VALUES (?,?,?) ON CONFLICT DO NOTHING")
          .run(binding,appointment,t).changes) fail("CONFLICT");
      return true;
    });
  }
  function eligible(g,t=now()) {
    const {authorId,reviewerId,userId,path}=g;
    if (new Set([authorId,reviewerId,userId]).size!==3) return false;
    const approval=current(hash(reviewerId),"approve",path,t);
    const execution=current(hash(userId),"simulate",path,t);
    if (!approval || !execution || approval!==db.prepare("SELECT appointment FROM confirmations WHERE binding=?")
        .get(fingerprint(g))?.appointment) return false;
    return {approval,execution};
  }
  // Called only inside the journal transaction.
  function bind(g) {
    const ids=eligible(g);
    if (!ids) return false;
    db.prepare("INSERT INTO assignments VALUES (?,?,?,?,?,?,?)").run(g.digest,g.path,
      hash(g.authorId),hash(g.reviewerId),hash(g.userId),ids.approval,ids.execution);
    const binding=fingerprint(g);
    const {confirmed}=db.prepare("SELECT confirmed FROM confirmations WHERE binding=?").get(binding);
    const seal=hash([g.digest,binding,confirmed,g.path,hash(g.authorId),hash(g.reviewerId),
      hash(g.userId),ids.approval,ids.execution]);
    db.prepare("INSERT INTO approval_evidence_v1 VALUES (?,?,?)").run(g.digest,binding,seal);
    return true;
  }
  function ongoing(digest) {
    if (!evidenceValid(digest)) return false;
    const a=db.prepare("SELECT * FROM assignments WHERE digest=?").get(digest),t=now();
    return !!a && a.approval===current(a.reviewer,"approve",a.path,t) &&
      a.execution===current(a.executor,"simulate",a.path,t);
  }
  function reviewAccess(digest,userId) {
    if (!evidenceValid(digest)) return false;
    const a=db.prepare("SELECT * FROM assignments WHERE digest=?").get(digest),subject=hash(userId);
    if (!a || [a.author,a.reviewer,a.executor].includes(subject)) return false;
    const appointment=current(subject,"reconcile",a.path,now());
    return appointment && {appointment,path:a.path};
  }
  function reconcile(digest,userId) {
    const access=reviewAccess(digest,userId);
    if (!access) return false;
    const {appointment}=access;
    db.prepare("INSERT INTO reconciliation_assignments VALUES (?,?)").run(digest,appointment);
    return true;
  }
  async function retention({bearer}) {
    const initial=await session(bearer);
    const actor=await permit(bearer,{action:"retentionReport"});
    const policy=await trusted(readRetentionPolicy,Object.freeze({action:"retentionReport",userId:actor}));
    const current=await session(bearer);
    if (current.userId!==actor || initial.userId!==actor || initial.sessionId!==current.sessionId || !db.isOpen) fail("FORBIDDEN");
    return require("./simulation-retention.cjs").retentionReport(file,policy,now());
  }
  return {api:Object.freeze({appoint,revoke,audit,confirmApproval,retention}),eligible,bind,ongoing,reviewAccess,reconcile,transaction};
}
module.exports={createGovernance,evidenceReader};
