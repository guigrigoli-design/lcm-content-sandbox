// Local workerd entrypoint, synthetic identity only. All DB operations use real private functions.
import pg from "../../tools/runtime-deps/node_modules/pg/lib/index.js";
import {createWorkerPgAdapters} from "../../tools/content-review/distributed-checkpoint/worker-pg.mjs";
import {createPersistentFetchBoundary,createPersistentWriteRehearsalBoundary} from "../../tools/content-review/distributed-checkpoint/fetch-boundary.mjs";
import identityModule from "../../tools/content-review/institutional-identity/contract.cjs";
import serviceModule from "../../tools/content-review/distributed-checkpoint/stateless.cjs";
import queueModule from "../../tools/content-review/shared-queue/server.cjs";
import checkpointModule from "../../tools/content-review/distributed-checkpoint/server.cjs";
import recoveryModule from "../../tools/content-review/review-recovery/server.cjs";
const head="a".repeat(40);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actors=Object.freeze({author:{userId:id(1),sessionId:id(2),role:"administrator",grant:id(90)},reviewer:{userId:id(3),sessionId:id(4),role:"researcher",grant:id(91)}});
// Test-only fault injection; fixed scenarios supplied by a separate entrypoint,
// not by headers, arbitrary SQL, query parameters or client-selected modes.
function faultPool(pool,fault){
 return {async connect(){
  const c=await pool.connect();let target=false;
  return {release:d=>c.release(d),async query(sql,args){
   if(typeof sql==="string"&&sql.startsWith("select lcm_review_queue."+fault.function+"("))target=true;
   if(target&&sql==="commit"){
    if(fault.rollback){await c.query("rollback");console.log("03G.6Z fixture rollback before "+fault.function);throw Error("INJECTED");}
    await c.query(sql,args);console.log("03G.6Z fixture lost acknowledgement "+fault.function);throw Error("INJECTED");
   }
   return c.query(sql,args);
  }};
 }};
}
export function createFixture({origin,marker,write=false,faults={}}){
 return {async fetch(request,env){
 if(env.LCM_REHEARSAL!==marker||new URL(request.url).origin!==origin)return new Response("BLOCKED",{status:403});
 if(request.method==="GET"&&request.url===origin+"/")return new Response("READY");
 let stage="identity-contract";
 try{
  const stamp=Date.now();
  const identity=identityModule.createIdentityContract({mode:"local-test",policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
   verifyToken:async b=>{
    if(!Object.hasOwn(actors,b))throw Error("invalid");
    return {...actors[b],aal:"aal2",expiresAt:stamp+60000};
   },
   readCurrent:async x=>{
    const a=Object.values(actors).find(v=>v.userId===x.userId&&v.sessionId===x.sessionId);
    if(!a)throw Error("invalid");
    return {...a,domainId:1,active:true,aal:"aal2",createdAt:stamp-1000,refreshedAt:stamp-1000,cutoff:null,notAfter:null,
     sessionCount:1,deleted:false,anonymous:false,bannedUntil:null};
   }});
  stage="binding-validation";
  const pools=createWorkerPgAdapters({mode:"local-test",Client:pg.Client,bindings:{queue:env.QUEUE,receipt:env.RECEIPT,assessment:env.ASSESSMENT}});
  stage="service-construction";
  const buildService=assessment=>serviceModule.createStatelessService({mode:"local-test",identity,readHead:async()=>head,
   authorize:async scope=>{
    const a=actors[scope.role];if(!a)throw Error("scope");
    return {...scope,id:a.grant,active:a.userId===scope.userId&&a.sessionId===scope.sessionId,grantedAt:stamp-1000,expiresAt:stamp+60000};
   },
   createAdapters:async server=>({loadSnapshot:queueModule.createPgQueueLoader(server,pools.queue),
    checkpoint:checkpointModule.createDistributedCheckpoint(server,assessment,pools.receipt),
    recover:recoveryModule.createRecovery(server,pools.receipt).recover})
  });
  stage="fetch-boundary";
  const boundary=write?createPersistentWriteRehearsalBoundary:createPersistentFetchBoundary;
  return await boundary({mode:"local-test",origin,marker,dispatch:async input=>{
   try{
    const fault=write&&Object.hasOwn(faults,input.command.attempt)?faults[input.command.attempt]:null;
    return await buildService(fault?faultPool(pools.assessment,fault):pools.assessment).dispatch(input);
   }catch{console.log("local fixture dispatch denied");throw Error("BLOCKED");}
  }})(request);
 }catch{console.log("03G.6Y fixture setup blocked at "+stage);return Response.json({error:"BLOCKED",mayRetry:false},{status:409,headers:{"Cache-Control":"no-store"}});}
}};
}
export default createFixture({origin:"http://127.0.0.1:18768",marker:"03g6y-local-only"});
