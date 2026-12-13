"use strict";
const {DatabaseSync}=require("node:sqlite");
const {dirname,join}=require("node:path");
const {lstatSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {classify}=require("./simulation-reconciliation.cjs");
const day=86400000;
const groups=["completed","reviewed","appointments"];
const digest=x=>typeof x==="string" && /^[0-9a-f]{64}$/.test(x);
const uuid=x=>typeof x==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
const time=x=>Number.isSafeInteger(x) && x>=0 && x<=8640000000000000;
const fields=(obj,allowed)=>obj && Object.getPrototypeOf(obj)===Object.prototype &&
  Object.keys(obj).every(k=>allowed.includes(k));
const invalid=()=>{throw Error("INVALID_RETENTION_POLICY");};
function validate(policy) {
  if (!fields(policy,["rules","holds"]) || !fields(policy.rules,groups)) invalid();
  for (const rule of Object.values(policy.rules)) {
    if (!fields(rule,["archiveDays","reviewDays"])) invalid();
    for (const n of Object.values(rule))
      if (!Number.isSafeInteger(n) || n<=0 || !Number.isSafeInteger(n*day)) invalid();
    if (rule.reviewDays!==undefined && !(rule.reviewDays>rule.archiveDays)) invalid();
  }
  const h=policy.holds;
  if (h===undefined) return;
  if (!fields(h,["all","digests","appointments"]) || typeof h.all!=="boolean" ||
      !Array.isArray(h.digests) || !Array.isArray(h.appointments) ||
      !h.digests.every(digest) || !h.appointments.every(uuid)) invalid();
}
function timestamp(value) {
  if (typeof value!=="string" || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) return NaN;
  const ms=Date.parse(value.replace(" ","T")+"Z");
  return time(ms) && new Date(ms).toISOString().slice(0,19).replace("T"," ")===value?ms:NaN;
}
function markerExists(directory,run) {
  let marker;
  try {
    if (!uuid(run)) return false;
    const path=join(directory,"run-"+run+".sqlite");
    const stat=lstatSync(path);
    if (!stat.isFile() || stat.nlink!==1) return false;
    marker=new DatabaseSync(path,{readOnly:true});
    return marker.prepare("SELECT id FROM marker").get()?.id===run;
  } catch {return false;}
  finally {marker?.close();}
}
function summarize(db,policy,at,directory) {
  const evidenceValid=require("./simulation-governance.cjs").evidenceReader(db);
  const holds=policy.holds;
  const heldRuns=new Set(holds?.digests),heldRoles=new Set(holds?.appointments);
  const counts={};
  for (const name of [...groups,"unresolved","confirmations"])
    counts[name]={total:0,preserve:0,archiveCandidate:0,disposalReview:0};
  const reasons={};
  function add(group,blocked,anchor) {
    const c=counts[group],rule=policy.rules[group];
    c.total++;
    const reason=blocked || (!holds?"holdsUnverified":holds.all?"auditHold":
      !time(anchor) || anchor>at?"invalidDate":!rule?.archiveDays?"noRule":
      at-anchor<rule.archiveDays*day?"withinPeriod":null);
    if (reason) {
      c.preserve++;
      reasons[reason]=(reasons[reason]||0)+1;
    } else if (rule.reviewDays && at-anchor>=rule.reviewDays*day) c.disposalReview++;
    else c.archiveCandidate++;
  }
  const appointments=new Map(db.prepare(`SELECT a.id,a.role,a.path,a.subject,a.starts,a.ends,a.issued,r.revoked
    FROM appointments a LEFT JOIN revocations r USING(id)`).all().map(a=>[a.id,a]));
  const linked=new Set();
  for (const row of db.prepare("SELECT appointment FROM confirmations").all()) {
    linked.add(row.appointment);
    add("confirmations","approvalEvidence");
  }
  const rows=db.prepare("SELECT seq,stage,recorded_at FROM simulation_events_v1 WHERE digest=? ORDER BY seq");
  const owner=db.prepare("SELECT run,executor FROM simulation_owners_v1 WHERE digest=?");
  const review=db.prepare("SELECT snapshot,reviewer,reason,recorded_at FROM simulation_reviews_v1 WHERE digest=?");
  const assignment=db.prepare("SELECT * FROM assignments WHERE digest=?");
  const reconciler=db.prepare("SELECT appointment FROM reconciliation_assignments WHERE digest=?");
  const runs=db.prepare(`SELECT digest FROM simulation_events_v1 UNION SELECT digest FROM assignments
    UNION SELECT digest FROM simulation_reviews_v1 UNION SELECT digest FROM simulation_owners_v1
    UNION SELECT digest FROM approval_evidence_v1 UNION SELECT digest FROM reconciliation_assignments`).all();
  for (const {digest:key} of runs) {
    const events=rows.all(key),o=owner.get(key),r=review.get(key),a=assignment.get(key);
    const rec=reconciler.get(key)?.appointment;
    const refs=[a?.approval,a?.execution,rec].filter(Boolean);
    refs.forEach(id=>linked.add(id));
    const state=classify(events);
    const validRole=(id,role,subject)=>{
      const entry=appointments.get(id);
      return entry && entry.role===role && entry.subject===subject && entry.path===a.path;
    };
    if (!digest(key) || !uuid(o?.run) || !a || o.executor!==a.executor ||
        !validRole(a.approval,"approve",a.reviewer) || !validRole(a.execution,"simulate",a.executor) ||
        state==="missing" || state==="invalid") {
      add("unresolved","inconsistent");continue;
    }
    if (!evidenceValid(key)) {add("unresolved","missingEvidence");continue;}
    if (state!=="completed" && !r) {add("unresolved","pending");continue;}
    if (r || rec) {
      const snapshot=createHash("sha256").update(JSON.stringify([key,events,o,state])).digest("hex");
      if (!r || !validRole(rec,"reconcile",r.reviewer) || r.snapshot!==snapshot ||
          !["failed","interrupted"].includes(state) ||
          r.reason!==(state==="failed"?"FAILURE_CONFIRMED":"INTERRUPTION_CONFIRMED")) {
        add("unresolved","inconsistent");continue;
      }
    }
    if (!markerExists(directory,o.run)) {add("unresolved","missingEvidence");continue;}
    const dates=events.map(e=>timestamp(e.recorded_at));
    if (r) dates.push(timestamp(r.recorded_at));
    const bad=dates.some((n,i)=>!time(n) || n>at || (i>0 && n<dates[i-1]));
    const held=heldRuns.has(key) || refs.some(id=>heldRoles.has(id));
    // The SQLite event clock stores whole seconds. Use the end of that second.
    add(r?"reviewed":"completed",held?"auditHold":bad?"invalidDate":null,dates.at(-1)+999);
  }
  for (const a of appointments.values()) {
    const end=a.revoked===null?a.ends:Math.min(a.ends,a.revoked);
    const bad=![a.starts,a.ends,a.issued,end].every(time) || a.starts>=a.ends || a.issued>at ||
      (a.revoked!==null && (!time(a.revoked) || a.revoked<a.issued || a.revoked>at));
    add("appointments",heldRoles.has(a.id)?"auditHold":bad?"invalidDate":
      linked.has(a.id)?"linkedEvidence":end>at?"activeOrScheduled":null,
      Math.max(end,a.revoked??0));
  }
  return {kind:"retention-simulation",asOf:at,counts,reasons,destructiveActionsAllowed:false};
}

// Open the existing governed database with SQLite's read-only flag. No path from the request.
function retentionReport(file,policy,at) {
  validate(policy);
  if (!time(at)) invalid();
  let db;
  try {
    db=new DatabaseSync(file,{readOnly:true});
    db.exec("PRAGMA query_only=ON; BEGIN");
    const result=summarize(db,policy,at,dirname(file));
    db.exec("COMMIT");
    return result;
  } catch {throw Error("RETENTION_UNAVAILABLE");}
  finally {db?.close();}
}
module.exports={retentionReport};
