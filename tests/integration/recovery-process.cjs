"use strict";
// Each invocation runs in a fresh process. Synthetic credentials and sessions only.
const {Pool}=require("pg");
const {readFileSync}=require("node:fs");
const {repository}=require("../../tools/content-review/simulation-scope.cjs");
const {createTrackedReviewService}=require("../../tools/content-review/review-mandate/server.cjs");
const {createRecovery}=require("../../tools/content-review/review-recovery/server.cjs");
async function run(){
 if(process.env.GITHUB_REPOSITORY_ID!=="1489289295"||process.env.PGDATABASE!=="lcm_local_increment"||
    process.env.PGHOST!=="127.0.0.1")throw Error("wrong rehearsal");
 const {mode,id,mandate,attempt}=JSON.parse(readFileSync(0,"utf8"));
 const server={mode:"local-test",repository,readHead:async()=>"a".repeat(40),verifySession:async()=>({
  userId:"00000000-0000-4000-8000-000000000003",sessionId:"00000000-0000-4000-8000-000000000004",aal:"aal2"
 })};
 const read=mode==="read";
 const pool=new Pool({host:"127.0.0.1",port:5432,ssl:false,database:"lcm_local_increment",max:1,connectionTimeoutMillis:3000,
  user:read?"lcm_receipt_login":"lcm_assessment_login",password:read?"synthetic-receipt-only":"synthetic-assessment-only"});
 const request={id,mandate,bearer:"synthetic"};
 try{
  if(read)return await createRecovery(server,pool).recover({...request,attempt});
  if(!["lost","aborted"].includes(mode))throw Error("invalid mode");
  let commits=0;
  const fault={connect:async()=>{
   const c=await pool.connect();
   return {release:discard=>c.release(discard),query:async(sql,params)=>{
    if(sql!=="commit")return c.query(sql,params);
    commits++;
    await c.query(mode==="lost"?"commit":"rollback");
    throw Error("simulated lost acknowledgement");
   }};
  }};
  const service=createTrackedReviewService(server,fault);
  const {binding}=await service.inspect(request);
  try{await service.decide({...request,binding,attempt,decision:"approve",reasonCode:"verified_content"});}
  catch(e){if(e.message==="REVIEW_COMMIT_UNCONFIRMED")return {state:e.message,commits};throw e;}
  throw Error("fault missing");
 }finally{await pool.end();}
}
run().then(x=>process.stdout.write(JSON.stringify(x))).catch(()=>{process.stderr.write("recovery process failed");process.exitCode=1;});
