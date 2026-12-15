"use strict";
const {randomBytes,randomUUID}=require("node:crypto");
const {createIdentityContract}=require("../../tools/content-review/institutional-identity/contract.cjs");
const {createAuthenticatedTransport}=require("../../tools/content-review/institutional-identity/transport.cjs");
const {serveAuthenticatedLocal}=require("../../tools/content-review/institutional-identity/http-local.cjs");
async function demo(options={}){
 const {fixture}=await import("./reviewer-demo.mjs");
 const {createReviewCenter}=await import("../../tools/admin-center/reviewer/center.mjs");
 const state=fixture(),base=await state.config.authorize(),now=Date.now(),head="a".repeat(40);
 const key=randomBytes(32).toString("hex"),grant=randomUUID(),expires=now+300000;
 state.active=true;
 const identity=createIdentityContract({mode:"local-test",policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true},
  verifyToken:async b=>{if(b!==key)throw Error("invalid");return {userId:base.userId,sessionId:base.sessionId,aal:"aal2",expiresAt:expires};},
  readCurrent:async x=>({...x,role:"researcher",domainId:1,active:state.active,aal:"aal2",createdAt:now-1000,refreshedAt:now-1000,
   cutoff:null,notAfter:null,sessionCount:1,deleted:false,anonymous:false,bannedUntil:null})});
 const transport=createAuthenticatedTransport({mode:"local-test",identity,readHead:async()=>head,
  authorize:async x=>({...x,id:grant,active:state.active&&x.role==="reviewer"&&(x.proposal===null||state.items.some(r=>r.id===x.proposal&&r.mandate===x.mandate&&!r.revoked&&r.expiresAt>Date.now())),grantedAt:now,expiresAt:expires}),
  readAuthor:async()=>{throw Error("not in fixture");},
  createReviewer:async({authorize})=>createReviewCenter({...state.config,authorize:async()=>({...await authorize(),items:state.items}),
   writer:{...state.config.writer,decide:async x=>{state.actions.push("write");return state.config.writer.decide(x);}},
   reader:{recover:async x=>{
    const r=await state.config.reader.recover(x);
    return r.state==="confirmed"?{...r,decidedAt:new Date(now).toISOString()}:r;
   }}})});
 const server=await serveAuthenticatedLocal({mode:"local-test",transport,...options});
 return {...server,key,state,transport};
}
module.exports={demo};
if(require.main===module){
 if(!process.stdout.isTTY||process.env.CI)throw Error("LOCAL_ONLY");
 demo().then(({origin,key,close})=>{
  process.stdout.write("Ensaio local · cinco minutos\n"+origin+"\nCódigo temporário: "+key+"\n");
  process.once("SIGINT",()=>void close());process.once("SIGTERM",()=>void close());
 });
}
