"use strict";
const assert=require("node:assert/strict");
const {pair}=require("./executor-proposal.cjs");
const {openLocalJournal}=require("../../tools/content-review/local-simulation-journal.cjs");
async function cases(t){
  const {f,config,plans}=await pair(t,true);
  const journal=openLocalJournal(f.dir,{});
  try{
    for(const [i,{id,digest}] of plans.entries()){
      const {grant}=await f.sim.executorView({id,bearer:"executor"});
      assert(journal.reserve(digest,grant.userId,grant));
      assert(journal.append(digest,1,"before_tree"));
      assert(journal.append(digest,2,"after_tree"));
      if(i===1)assert(journal.append(digest,3,"reconciliation_required_commit"));
      journal.release(digest);
    }
  }finally{journal.close();}
  const review={mode:"local-test",sim:f.sim,bearer:"reconciler",assigned:plans.map(p=>p.digest)};
  return {f,config,review};
}
module.exports={cases};
