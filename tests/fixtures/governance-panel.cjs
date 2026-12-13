"use strict";
const {setup}=require("./executor-proposal.cjs");
async function panel(t){
  const f=setup(t,"news",true),plan=await f.preview();
  await f.appoint(f.sim,plan.path);
  await f.sim.governance.confirmApproval({id:f.id,digest:plan.digest,bearer:"reviewer"});
  f.permission=plan;
  const {manager,reviewer,executor,reconciler}=f.actors;
  const people=[reviewer,executor,reconciler].map(({userId},i)=>({userId,label:"Perfil de teste "+(i+1)}));
  const config={mode:"local-test",api:f.sim.governance,bearer:"manager",manager,people};
  return {f,config};
}
module.exports={panel};
