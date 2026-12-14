"use strict";
const {createHash}=require("node:crypto");
const {isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs");
const {prepareTransfer}=require("./ic-transfer.cjs");
const {openJournal,hash,files}=require("./admission-journal-local.cjs");
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const fail=code=>{throw Error(code);};

// Server-owned dependencies only. The author and reviewer services use their
// own sessions. No browser-provided document, path, approval or actor is trusted.
function createAdmissionSimulation(config,directory){
  const {mode,queue,decisions,lifecycle,verifySession,readHead,readSnapshot,assignment,authorize}=config;
  if(mode!=="local-test"||![queue?.inspect,decisions?.status,lifecycle?.history,verifySession,readHead,
    readSnapshot,assignment,authorize].every(fn=>typeof fn==="function"))fail("LOCAL_ONLY");
  const journal=openJournal(directory);
  const session=async key=>verifyActor(await verifySession(key));
  async function appointments(){
    const grants=await Promise.all(files.map(path=>assignment(path)));
    if(!grants.every(uuid)||new Set(grants).size!==2)fail("FORBIDDEN");
    return grants;
  }
  async function read(id){
    if(!uuid(id))fail("INVALID_REQUEST");
    const author=await session("author"),reviewer=await session("reviewer");
    const baseSha=await readHead(),grants=await appointments();
    if(author.userId===reviewer.userId||author.sessionId===reviewer.sessionId||!/^[a-f0-9]{40}$/.test(baseSha))fail("FORBIDDEN");
    const q=await queue.inspect({bearer:"author",id});
    if(q.status!=="found"||q.relationship!=="author"||q.kind!=="admission"||q.id!==id||
      q.reviewerId!==reviewer.userId||q.baseSha!==baseSha||!uuid(q.draftId))fail("INVALID_PROPOSAL");
    const d=await decisions.status({bearer:"reviewer",id});
    const h=await lifecycle.history({bearer:"author",id:q.draftId});
    const v=q.inspection,p=v?.proposal;
    const evidenceHash=createHash("sha256").update(["lcm-review-decision-v1",id,q.kind,q.draftId,q.version,
      q.lifecycleRevision,baseSha,q.contentDigest,q.reviewerId].join("|")).digest("hex");
    if(d.status!=="decided"||d.decision!=="approve"||d.reasonCode!=="verified_content"||d.stale||
      d.id!==id||!uuid(d.decisionId)||d.reviewerId!==reviewer.userId||d.baseSha!==baseSha||
      d.evidenceHash!==evidenceHash)fail("REVIEW_NOT_APPROVED");
    if(h.status!=="found"||h.stale||h.archived!==false||h.id!==q.draftId||h.baseSha!==baseSha||
      h.lifecycleRevision!==q.lifecycleRevision||h.versions[0]?.version!==q.version||
      h.versions[0].contentDigest!==q.contentDigest||v?.status!=="found"||v.id!==q.draftId||
      v.baseSha!==baseSha||v.contentDigest!==q.contentDigest||v.version!==q.version||
      v.studentDigest!==h.studentDigest||v.input?.studentDigest!==h.studentDigest||
      p?.actorId!==author.userId||p.baseSha!==baseSha||p.atomicFilesRequired!==true||
      p.admissionEffective!==false||p.syntheticOnly!==true||p.writeEnabled!==false||p.deployEnabled!==false)fail("STALE_EVIDENCE");
    const s=await readSnapshot(baseSha);
    if(s.sha!==baseSha||s.stage!=="local-rehearsal"||s.schema!=="three-domains-v1")fail("STALE_BASE");
    const candidate=prepareTransfer({...v.input,data:s.data,assets:s.assets});
    for(const key of ["history","changes","counts","proposedFiles"])if(!same(candidate[key],p[key]))fail("INVALID_PAIR");
    const prints=files.map(path=>hash(candidate.proposedFiles[path]));
    const fileDigests=Object.fromEntries(files.map((path,i)=>[path,prints[i]]));
    const {history,counts,changes}=candidate;
    if(hash({input:v.input,evidence:{history,counts,changes,fileDigests}})!==q.contentDigest)fail("INVALID_DIGEST");
    const binding={kind:"admission-simulation-v1",id,version:q.version,baseSha,authorId:author.userId,
      reviewerId:reviewer.userId,decisionId:d.decisionId,evidenceHash,grants,prints};
    if(await readHead()!==baseSha||!same(author,await session("author"))||!same(reviewer,await session("reviewer"))||
      !same(grants,await appointments()))fail("CHANGED_CONTEXT");
    return {plan:{...binding,digest:hash(binding),before:[hash(s.data.ic),hash(s.data.researchers)]},candidate,author,reviewer,baseline:hash([s.data,s.assets])};
  }
  async function preview({id,bearer}){
    const initial=await session(bearer),{plan,reviewer}=await read(id);
    if(!same(initial,reviewer)||!same(initial,await session(bearer)))fail("FORBIDDEN");
    return plan;
  }
  async function access({id,bearer,digest},action,commit=false){
    const actor=await session(bearer),{plan,candidate,author,reviewer,baseline}=await read(id);
    if(digest!==plan.digest||[author,reviewer].some(x=>x.userId===actor.userId||x.sessionId===actor.sessionId))fail("FORBIDDEN");
    const request={action,...actor,id,digest,decisionId:plan.decisionId,baseSha:plan.baseSha,paths:files};
    if(await authorize(Object.freeze(request))!==true||!same(actor,await session(bearer))||
       await readHead()!==plan.baseSha||!same(plan.grants,await appointments()))fail("FORBIDDEN");
    if(commit){
      // Re-read after the authorization round trip before entering the local transaction.
      const fresh=await read(id);
      if(baseline!==fresh.baseline||!same(plan,fresh.plan)||!same(author,fresh.author)||!same(reviewer,fresh.reviewer)||
        await authorize(request)!==true||!same(actor,await session(bearer))||
        await readHead()!==plan.baseSha)fail("CHANGED_CONTEXT");
    }
    const result=journal.inspect(plan);
    if(action!=="simulateAdmission"&&(!result.outcome||result.executor===hash(actor.userId)))fail("FORBIDDEN");
    if(action==="simulateAdmission"&&result.executor&&result.executor!==hash(actor.userId))fail("FORBIDDEN");
    const proof=hash([request,result]);
    return {actor,plan,candidate,result,proof,baseline};
  }
  async function view(input,review=false){
    const {plan,candidate,result,proof}=await access(input,review?"reconcileAdmission":"simulateAdmission");
    const {student,admittedResearcher}=candidate.history;
    const {status,outcome,files:count,reason}=result;
    return {proof,version:plan.version,status:!review&&outcome?outcome:status,files:count,outcome,
      ...(review?{reason}:{student,admittedResearcher,counts:candidate.counts})};
  }
  async function simulate(input,proof){
    const {actor,plan,candidate,result,proof:current}=await access(input,"simulateAdmission",true);
    if(current!==proof||result.status!=="missing")fail("STALE_OR_REPLAYED");
    const done=journal.apply(plan,actor.userId,candidate.proposedFiles);
    return {kind:"simulation-only",status:done.status,files:done.files,published:false};
  }
  async function reconcile(input,proof,reason){
    const {actor,plan,result,proof:current}=await access(input,"reconcileAdmission",true);
    if(current!==proof||result.reason!==reason)fail("REVIEW_BLOCKED");
    const done=journal.reconcile(plan,actor.userId,result.snapshot,reason);
    return {status:done.status,files:done.files,published:false};
  }
  // Only the trusted local controller may advance a reconciled revision.
  async function advance(input){
    const {plan,baseline}=await access(input,"advanceAdmission",true);
    return journal.advance(plan,baseline);
  }
  return Object.freeze({preview,view,simulate,reconcile,advance,close:journal.close});
}
module.exports={createAdmissionSimulation};
