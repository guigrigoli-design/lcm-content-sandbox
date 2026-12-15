"use strict";
const {randomBytes,randomUUID}=require("node:crypto");
const {createStatelessService}=require("../../tools/content-review/distributed-checkpoint/stateless.cjs");
const {createIdentityContract}=require("../../tools/content-review/institutional-identity/contract.cjs");
const {servePersistentLocal}=require("../../tools/content-review/institutional-identity/http-local.cjs");
async function demo(){
 const {fixture}=await import("./reviewer-demo.mjs"),base=fixture(),user=await base.config.authorize();
 const key=randomBytes(32).toString("hex"),stamp=Date.now(),head="a".repeat(40),grant=randomUUID(),expires=stamp+300000;
 const author="00000000-0000-4000-8000-000000000090",session="00000000-0000-4000-8000-000000000091";
 const checkpoints=new Map(),receipts=new Map(),state={active:true,lose:false,hidden:false,writes:0,reserves:0,instances:0};
 const identity=createIdentityContract({mode:"local-test",policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
  verifyToken:async b=>{if(b!==key)throw Error("invalid");return {userId:user.userId,sessionId:user.sessionId,aal:"aal2",expiresAt:expires};},
  readCurrent:async x=>({...x,role:"researcher",domainId:1,active:state.active,aal:"aal2",createdAt:stamp-1000,refreshedAt:stamp-1000,
   cutoff:null,notAfter:null,sessionCount:1,deleted:false,anonymous:false,bannedUntil:null})});
 const find=x=>{const r=base.items.find(r=>r.id===x.id&&r.mandate===x.mandate&&!r.revoked&&r.expiresAt>Date.now());if(!r)throw Error("scope");return r;};
 const status=x=>{find(x);const c=checkpoints.get(x.id);return c?{state:c.state,attempt:c.attempt,mayRetry:false}:{state:"not_observed",mayRetry:false};};
 const transport={dispatch:async input=>{
  state.instances++;
  const service=createStatelessService({mode:"local-test",identity,readHead:async()=>head,
   authorize:async x=>({...x,id:grant,active:state.active&&x.role==="reviewer",grantedAt:stamp,expiresAt:expires}),
   createAdapters:async bound=>({
    loadSnapshot:async a=>{await bound.readHead();return {head,rows:base.items.filter(r=>!r.revoked&&r.expiresAt>Date.now()).map(r=>({
     id:r.id,authorId:author,authorSession:session,reviewerId:user.userId,baseSha:head,kind:r.kind,version:r.version,title:r.title,
     decided:receipts.has(r.id),mandate:{id:r.mandate,reviewerId:user.userId,reviewerSession:user.sessionId,grantedAt:stamp-1000,expiresAt:r.expiresAt,revoked:false}}))};},
    checkpoint:{
     view:async x=>{await bound.verifySession(x.bearer);find(x);const v=await base.config.writer.inspect(x);return {id:x.id,version:v.version,content:v.content,binding:v.binding};},
     status:async x=>{await bound.verifySession(x.bearer);return status(x);},
     reserve:async x=>{await bound.verifySession(x.bearer);find(x);if(checkpoints.has(x.id))throw Error("duplicate");checkpoints.set(x.id,{state:"reserved",attempt:x.attempt});state.reserves++;return {saved:true};},
     decide:async x=>{await bound.verifySession(x.bearer);const c=checkpoints.get(x.id);if(!c||c.state!=="reserved"||c.attempt!==x.attempt)throw Error("duplicate");
      c.state="claimed";state.writes++;
      const r={id:x.id,attempt:x.attempt,decisionId:randomUUID(),decision:x.decision,reasonCode:x.reasonCode};
      receipts.set(x.id,r);c.state="recorded";if(state.lose)throw Error("lost response");return r;}
    },
    recover:async x=>{await bound.verifySession(x.bearer);const r=receipts.get(x.id);return !r||state.hidden?{state:"not_visible",mayRetry:false}:{...r,state:"confirmed",decidedAt:new Date(stamp).toISOString(),mayRetry:false};}
   })});
  return service.dispatch(input);
 }};
 const server=await servePersistentLocal({mode:"local-test",transport});
 return {...server,key,state,checkpoints,receipts,rows:base.items};
}
module.exports={demo};
if(require.main===module){
 if(!process.stdout.isTTY||process.env.CI)throw Error("LOCAL_ONLY");
 demo().then(({origin,key,close})=>{
  process.stdout.write("Ensaio sintético de continuidade · cinco minutos\n"+origin+"\nCódigo temporário: "+key+"\n");
  process.once("SIGINT",()=>void close());process.once("SIGTERM",()=>void close());
 });
}
