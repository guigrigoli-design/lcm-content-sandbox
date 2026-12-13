"use strict";
// Local test adapter. No HTTP handler, database grants, Git transport or publish operation.
const {createHash}=require("node:crypto");
const {verifyActor}=require("./gate.cjs");
const {validate}=require("../../js/content-safety.js");
const {createGovernedSimulator}=require("./simulate-approved.cjs");
const hash=value=>createHash("sha256").update(value,"utf8").digest("hex");
const uuid=x=>typeof x==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const fail=code=>{throw Error(code);};

// The browser never supplies identities or content. Check the author's relationship,
// the current reviewer's access and current draft history via the existing functions.
const sql=`select src.q, lcm_review_queue.decision_status($3::uuid,$4::uuid,$5::uuid) as decision,
  case when src.q->>'kind'='editorial' then
    lcm_admin_drafts.history($1::uuid,$2::uuid,(src.q->>'draftId')::uuid) end as history
  from (select lcm_review_queue.inspect($1::uuid,$2::uuid,$5::uuid) as q offset 0) src`;

function createEditorialSimulation(config,directory) {
  if(config?.mode!=="local-test" || !["query","participants","verifySession","readHead","authorize",
    "authorizeGovernance","authorizeReconciliation"].every(k=>typeof config[k]==="function"))
    fail("LOCAL_ONLY");
  const {query,participants,readHead}=config;
  async function readProposal(id) {
    if(!uuid(id)) fail("INVALID_REQUEST");
    let author,reviewer,result,head;
    try {
      const pair=await participants();
      author=verifyActor(pair.author);
      reviewer=verifyActor(pair.reviewer);
      if(author.userId===reviewer.userId || author.sessionId===reviewer.sessionId) fail("FORBIDDEN");
      result=await query(sql,[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId,id]);
      head=await readHead();
    } catch {fail("REVIEW_UNAVAILABLE");}
    if(result?.rows?.length!==1) fail("REVIEW_UNAVAILABLE");
    const {q,decision:d,history:h}=result.rows[0];
    if(q?.status!=="found" || q.relationship!=="author" || q.id!==id || q.kind!=="editorial" ||
       !uuid(q.draftId) || !Number.isInteger(q.version) || q.version<1 || q.version>100 ||
       !Number.isInteger(q.lifecycleRevision) || q.lifecycleRevision<0 || q.lifecycleRevision>1000 ||
       q.reviewerId!==reviewer.userId || !uuid(q.reviewerId) || !uuid(author.userId) ||
       d?.status!=="decided" || d.id!==id || !uuid(d.decisionId) || d.reviewerId!==q.reviewerId ||
       d.decision!=="approve" || d.reasonCode!=="verified_content") fail("REVIEW_NOT_APPROVED");
    const v=q.payload;
    if(typeof head!=="string" || !/^[a-f0-9]{40}$/.test(head) || q.baseSha!==head ||
       d.baseSha!==head || h?.status!=="found" || h.id!==q.draftId || h.archived!==false ||
       h.baseSha!==head || h.lifecycleRevision!==q.lifecycleRevision ||
       !Array.isArray(h.versions) || h.versions[0]?.version!==q.version ||
       h.versions[0].contentDigest!==q.contentDigest || v?.status!=="found" ||
       v.id!==q.draftId || v.version!==q.version || v.baseSha!==head ||
       v.path!==h.path || v.contentDigest!==q.contentDigest) fail("STALE_EVIDENCE");
    const {path,content}=v;
    if(!["data_news.json","data_events.json"].includes(path) || typeof content!=="string" ||
       Buffer.byteLength(content)>250000 || hash(content)!==q.contentDigest) fail("INVALID_CONTENT");
    let rows;
    try {rows=JSON.parse(content);} catch {fail("INVALID_CONTENT");}
    if(JSON.stringify(rows)!==content || !validate(path==="data_news.json"?"news":"events",rows))
      fail("INVALID_CONTENT");
    const evidenceHash=hash(["lcm-review-decision-v1",id,q.kind,q.draftId,q.version,
      q.lifecycleRevision,head,q.contentDigest,q.reviewerId].join("|"));
    if(d.evidenceHash!==evidenceHash) fail("STALE_EVIDENCE");
    const review={kind:q.kind,draftId:q.draftId,version:q.version,lifecycleRevision:q.lifecycleRevision,
      contentDigest:q.contentDigest,evidenceHash,reasonCode:d.reasonCode};
    const approvedDigest=hash(JSON.stringify({path,baseSha:head,content}));
    return {id,authorId:author.userId,reviewerId:q.reviewerId,decisionId:d.decisionId,
      status:"approved",path,baseSha:head,content,review,approvedDigest};
  }
  const sim=createGovernedSimulator({...config,readProposal},directory);
  async function preview({id,bearer}) {
    const actor=verifyActor(await config.verifySession(bearer));
    const p=await readProposal(id);
    if(actor.userId!==p.reviewerId) fail("FORBIDDEN");
    const again=verifyActor(await config.verifySession(bearer));
    if(again.userId!==actor.userId || again.sessionId!==actor.sessionId) fail("FORBIDDEN");
    return {id,path:p.path,baseSha:p.baseSha,review:p.review,digest:p.approvedDigest,
      decisionId:p.decisionId,simulationOnly:true,published:false};
  }
  async function executorView({id,bearer}) {
    const actor=verifyActor(await config.verifySession(bearer));
    const p=await readProposal(id);
    const grant=Object.freeze({action:"simulate",id,digest:p.approvedDigest,baseSha:p.baseSha,
      path:p.path,decisionId:p.decisionId,review:Object.freeze(p.review),authorId:p.authorId,
      reviewerId:p.reviewerId,userId:actor.userId,sessionId:actor.sessionId});
    if(await config.authorize(grant)!==true) fail("FORBIDDEN");
    const again=verifyActor(await config.verifySession(bearer));
    if(again.userId!==actor.userId || again.sessionId!==actor.sessionId || !sim.eligible(grant)) fail("FORBIDDEN");
    const {status,reason}=sim.inspect(grant.digest);
    return {grant,rows:JSON.parse(p.content),status,reason,stages:sim.history(grant.digest)};
  }
  const {eligible,...publicApi}=sim;
  return Object.freeze({...publicApi,preview,executorView});
}
module.exports={createEditorialSimulation};
