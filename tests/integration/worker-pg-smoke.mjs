// Local workerd entrypoint, synthetic identity only. All DB operations use real private functions.
import pg from "../../tools/runtime-deps/node_modules/pg/lib/index.js";
import {createWorkerPgAdapters} from "../../tools/content-review/distributed-checkpoint/worker-pg.mjs";
import {createPersistentFetchBoundary} from "../../tools/content-review/distributed-checkpoint/fetch-boundary.mjs";
import identityModule from "../../tools/content-review/institutional-identity/contract.cjs";
import serviceModule from "../../tools/content-review/distributed-checkpoint/stateless.cjs";
import queueModule from "../../tools/content-review/shared-queue/server.cjs";
import checkpointModule from "../../tools/content-review/distributed-checkpoint/server.cjs";
import recoveryModule from "../../tools/content-review/review-recovery/server.cjs";
const origin="http://127.0.0.1:18768",head="a".repeat(40);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actors=Object.freeze({author:{userId:id(1),sessionId:id(2),role:"administrator",grant:id(90)},reviewer:{userId:id(3),sessionId:id(4),role:"researcher",grant:id(91)}});
export default {async fetch(request,env){
 if(env.LCM_REHEARSAL!=="03g6y-local-only"||new URL(request.url).origin!==origin)return new Response("BLOCKED",{status:403});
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
  const service=serviceModule.createStatelessService({mode:"local-test",identity,readHead:async()=>head,
   authorize:async scope=>{
    const a=actors[scope.role];if(!a)throw Error("scope");
    return {...scope,id:a.grant,active:a.userId===scope.userId&&a.sessionId===scope.sessionId,grantedAt:stamp-1000,expiresAt:stamp+60000};
   },
   createAdapters:async server=>({loadSnapshot:queueModule.createPgQueueLoader(server,pools.queue),
    checkpoint:checkpointModule.createDistributedCheckpoint(server,pools.assessment,pools.receipt),
    recover:recoveryModule.createRecovery(server,pools.receipt).recover})
  });
  stage="fetch-boundary";
  return await createPersistentFetchBoundary({mode:"local-test",origin,dispatch:async input=>{
   try{return await service.dispatch(input);}catch{console.log("03G.6Y fixture dispatch denied");throw Error("BLOCKED");}
  }})(request);
 }catch{console.log("03G.6Y fixture setup blocked at "+stage);return Response.json({error:"BLOCKED",mayRetry:false},{status:409,headers:{"Cache-Control":"no-store"}});}
}};
