"use strict";
const {randomUUID}=require("node:crypto");
const {createEditorialSimulation}=require("../../tools/content-review/editorial-simulation-local.cjs");
const actor=()=>({userId:randomUUID(),sessionId:randomUUID(),role:"administrator",aal:"aal2",active:true,sessionValid:true});
function harness(dir,query) {
  const author=actor(),reviewer=actor(),manager=actor(),executor=actor(),reconciler=actor();
  Object.assign(author,{userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222"});
  Object.assign(reviewer,{userId:"44444444-4444-4444-8444-444444444444",sessionId:"55555555-5555-4555-8555-555555555555"});
  const actors={author,reviewer,manager,executor,reconciler};
  const state={actors,head:"b".repeat(40),permission:null};
  const open=()=>createEditorialSimulation({mode:"local-test",query,
    participants:()=>({author,reviewer}),verifySession:key=>actors[key],readHead:()=>state.head,
    authorizeGovernance:g=>g.action==="appoint"?g.userId===manager.userId:
      g.action==="confirmApproval" && g.userId===reviewer.userId,
    authorize:g=>g.action==="simulate" && g.userId===executor.userId && g.sessionId===executor.sessionId &&
      g.id===state.permission?.id && g.digest===state.permission.digest &&
      g.decisionId===state.permission.decisionId && g.review.evidenceHash===state.permission.review.evidenceHash,
    authorizeReconciliation:g=>g.action==="reconcile" && g.userId===reconciler.userId
  },dir);
  async function appoint(sim,path) {
    const starts=Date.now();
    for(const [person,role] of [[reviewer,"approve"],[executor,"simulate"],[reconciler,"reconcile"]])
      await sim.governance.appoint({bearer:"manager",subjectId:person.userId,role,path,starts,ends:starts+300000});
  }
  return Object.assign(state,{open,appoint});
}
module.exports={harness};
