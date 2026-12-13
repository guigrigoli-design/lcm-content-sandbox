"use strict";
const {createHash} = require("node:crypto");
const {createSubmission} = require("./writer.cjs");

const uuid = value => typeof value === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const deny = code => { throw new Error(code); };

// Never propagate provider diagnostics, credentials or returned objects to callers.
async function readTrusted(provider, ...args) {
  try { return structuredClone(await provider(...args)); }
  catch { deny("PROVIDER_UNAVAILABLE"); }
}

// Server-side adapters only. No transport or hosted journal can be injected.
function createGovernedSimulator(providers,directory) {
  if (!providers || typeof providers.authorizeGovernance!=="function") deny("FORBIDDEN");
  const {openLocalJournal}=require("./local-simulation-journal.cjs");
  return buildSimulator(providers,openLocalJournal(directory,providers));
}

function buildSimulator({readProposal, verifySession, readHead, authorize, authorizeReconciliation}, local) {

  async function simulate({id, bearer, digest},expectedGrant) {
    if (!uuid(id) || typeof digest !== "string" || !/^[0-9a-f]{64}$/.test(digest) ||
        typeof bearer !== "string" || !bearer || bearer.length > 16384) deny("INVALID_REQUEST");
    let binding=expectedGrant && hash(expectedGrant), plan, currentGrant;
    const verify = async () => {
      const actor = await readTrusted(verifySession, bearer);
      if (!uuid(actor?.userId) || !uuid(actor.sessionId) || actor.role !== "administrator" ||
          actor.active !== true || actor.sessionValid !== true || actor.aal !== "aal2") deny("FORBIDDEN");
      const p = await readTrusted(readProposal, id);
      if (p?.id !== id || p.status !== "approved" || !uuid(p.authorId) ||
          !uuid(p.reviewerId) || p.authorId === p.reviewerId || !uuid(p.decisionId) ||
          !p.review || !/^[a-f0-9]{64}$/.test(p.review.evidenceHash) || p.approvedDigest !== digest) deny("INVALID_APPROVAL");
      const {path, baseSha, content} = p;
      if (typeof baseSha !== "string" || !/^[a-f0-9]{40}$/.test(baseSha) || typeof path !== "string" ||
          typeof content !== "string" || Buffer.byteLength(content) > 262144 ||
          hash({path, baseSha, content}) !== digest) deny("INTEGRITY");
      const grant = {action:"simulate", id, digest, baseSha, path, decisionId:p.decisionId,
        review:p.review, authorId:p.authorId, reviewerId:p.reviewerId, userId:actor.userId, sessionId:actor.sessionId};
      const current = hash(grant);
      if (binding && current !== binding) deny("CHANGED_CONTEXT");
      if (await readTrusted(authorize, Object.freeze(grant)) !== true) deny("FORBIDDEN");
      if (local && !local.eligible(grant,owned)) deny("FORBIDDEN");
      currentGrant=grant;
      binding = current;
      plan ??= Object.freeze({kind:"review-plan-only", repository:"guigrigoli-design/lcm-content-sandbox",
        baseBranch:"main", requiresHumanReview:true, actorId:actor.userId, path, baseSha, content, digest});
      return actor;
    };
    const stages = [];
    let owned=false;
    const journal = {
      reserve() {
        if (!local.reserve(digest,plan.actorId,currentGrant)) return false;
        owned=true;
        stages.push("reserved");
        return true;
      },
      record({state}) {
        if (local && !local.append(digest, stages.length, state)) return false;
        stages.push(state);
        return true;
      }
    };
    // Synthetic IDs are confined to the writer. Never expose its real-write success envelope.
    const github = {
      baseTree: p => hash(["base",p.baseSha]).slice(0,40),
      createTree: (p,base) => hash(["tree",base,p.digest]).slice(0,40),
      createCommit: (p,tree) => hash(["commit",tree,p.baseSha]).slice(0,40),
      createRef: p => "content-review/" + p.digest,
      createDraftPR: () => 1
    };
    const submit = createSubmission({verifySession:verify, prepare:()=>plan, readHead:async()=>{
      const head=await readTrusted(readHead);
      if (local?.governance && !local.eligible(currentGrant,owned)) deny("FORBIDDEN");
      return head;
    }, journal, github});
    try { await submit({bearer, approvedDigest:digest}); }
    finally { if (owned) local.release(digest); }
    return {kind:"simulation-only", digest, path:plan.path, baseSha:plan.baseSha,
      bytes:Buffer.byteLength(plan.content), stages:[...stages], published:false};
  }
  {
    const {reviewService}=require("./simulation-reconciliation.cjs");
    const read=reviewService(local,{verifySession,authorize:authorizeReconciliation},true);
    const reviewView=({digest,bearer})=>read({digest,bearer,snapshot:local.inspect(digest).snapshot});
    return Object.freeze({simulate, reviewView, eligible:grant=>local.eligible(grant,false), history:local.history, close:local.close,
      inspect:local.inspect, pending:local.pending, governance:local.governance,
      reconcile:reviewService(local,{verifySession,authorize:authorizeReconciliation})});
  }

}
module.exports = {createGovernedSimulator};
