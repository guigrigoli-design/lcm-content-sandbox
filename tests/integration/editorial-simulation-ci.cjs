"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {harness}=require("../fixtures/editorial-simulation.cjs");
const {createLocalPools}=require("../../tools/content-review/local-pools.cjs");

module.exports=async function checkSimulation(editorial,admission,browser,event) {
  const env=process.env;
  if(env.GITHUB_REPOSITORY!=="guigrigoli-design/lcm-content-sandbox" || env.GITHUB_REPOSITORY_ID!=="1489289295" ||
    env.PGHOST!=="127.0.0.1" || env.PGDATABASE!=="lcm_local_ci" || env.LCM_DISPOSABLE_BROWSER_DB!=="yes")
    throw Error("DISPOSABLE_CI_ONLY");
  const pools=createLocalPools({Pool:require("pg").Pool,host:"127.0.0.1",port:5432,database:"lcm_local_ci",
    credentials:Object.fromEntries(["authorizer","writer","reader","decider"].map(k=>[k,
      {user:"lcm_login_"+k,password:"synthetic-password-"+k}])),
    limits:{max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:10000,statementTimeoutMs:1000,
      lockTimeoutMs:500,queryTimeoutMs:3000}});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-03g5k-"));
  let sim;
  try {
    const f=harness(dir,pools.writerQuery);
    sim=f.open();
    await assert.rejects(sim.preview({id:admission,bearer:"reviewer"}),/REVIEW_NOT_APPROVED/);
    const plan=await sim.preview({id:editorial,bearer:"reviewer"});
    assert.equal(plan.path,"data_news.json");
    assert.equal(plan.review.version,1);
    assert.equal(plan.review.kind,"editorial");
    assert.equal(new Set([plan.digest,plan.review.contentDigest,plan.review.evidenceHash]).size,3);
    await f.appoint(sim,plan.path);
    const input={id:editorial,digest:plan.digest};
    await sim.governance.confirmApproval({...input,bearer:"reviewer"});
    const run=()=>sim.simulate({...input,bearer:"executor"});
    await assert.rejects(run(),/FORBIDDEN/);
    assert.deepEqual(sim.history(plan.digest),[]);
    const other=await sim.preview({id:event,bearer:"reviewer"});
    assert.equal(other.path,"data_events.json");
    await f.appoint(sim,other.path);
    await sim.governance.confirmApproval({id:event,digest:other.digest,bearer:"reviewer"});
    f.permissions.set(event,other);
    const {data}=require("../../tools/admin-center/fixtures.js");
    await require("../browser/executor-flow.cjs")(browser,{
      mode:"local-test",sim,bearer:"executor",assigned:[editorial,event],
      baseline:(file,sha)=>sha===f.head?({"data_news.json":data.news,"data_events.json":data.events})[file]:null,
      labels:id=>id===f.actors.author.userId?"Autor de teste":id===f.actors.reviewer.userId?"Revisor de teste":"Identidade restrita"
    },"Synthetic review UI news",allowed=>{if(allowed)f.permissions.set(editorial,plan);else f.permissions.delete(editorial);});
    assert.deepEqual(sim.history(plan.digest),["reserved","before_tree","after_tree","before_commit","after_commit",
      "before_ref","after_ref","before_pr","after_pr","completed"]);
    assert.deepEqual(sim.history(other.digest),sim.history(plan.digest));
    sim.close();sim=f.open();
    assert.equal(sim.inspect(other.digest).status,"completed");
    assert.deepEqual(sim.pending(),[]);
    await assert.rejects(sim.simulate({id:event,bearer:"executor",digest:other.digest}),/DUPLICATE_OR_PENDING/);
    console.log("MULTI_QUEUE_OK: two approvals, independent grants and journals, both replays refused");
    assert.equal(sim.inspect(plan.digest).status,"completed");
    await assert.rejects(run(),/DUPLICATE_OR_PENDING/);
    assert.deepEqual(await sim.preview({id:editorial,bearer:"reviewer"}),plan);
    console.log("EDITORIAL_SIMULATION_OK: Chromium submission, PostgreSQL evidence, separate authorization, SQLite restart, replay blocked");
  } finally {
    sim?.close();await pools.close();fs.rmSync(dir,{recursive:true,force:true});
  }
};
