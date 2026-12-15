"use strict";
// Local request router. No HTTP listener, no hosted credentials, no new grants.
// Each session has exactly one role. Underlying services still enforce scope and atomicity.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const exact=(x,s)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===s;
const check=ok=>{if(!ok)throw Error("TRANSPORT_BLOCKED");};
const codes={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
const actorFields=["userId","sessionId","role","domainId","aal","cutoff","createdAt"];
const same=(a,b)=>actorFields.every(k=>a[k]===b[k]);
function validate(cmd,role){
 if(exact(cmd,"action")&&cmd.action==="logout")return;
 check(cmd&&typeof cmd==="object"&&!Array.isArray(cmd));
 if(role==="author"){check(exact(cmd,"action,page")&&cmd.action==="list"&&cmd.page==="mine");return;}
 const {page,action}=cmd;
 if(exact(cmd,"action,page")&&action==="list"){check(["home","received","history","checking"].includes(page));return;}
 check(page==="received"||(["history","checking"].includes(page)&&["open","read"].includes(action)));
 check(uuid(cmd.id)&&uuid(cmd.mandate));
 if(action==="open"){check(exact(cmd,"action,id,mandate,page"));return;}
 check(attempt(cmd.attempt));
 if(action==="save"||action==="read"){check(exact(cmd,"action,attempt,id,mandate,page"));return;}
 check(action==="write"&&exact(cmd,"action,attempt,binding,decision,id,mandate,page,reasonCode")&&
  typeof cmd.binding==="string"&&/^[a-f0-9]{64}$/.test(cmd.binding)&&
  typeof cmd.decision==="string"&&Object.hasOwn(codes,cmd.decision)&&codes[cmd.decision].includes(cmd.reasonCode));
}
function createAuthenticatedTransport({mode,identity,readHead,authorize,createReviewer,readAuthor,now=Date.now,maxSessions=32}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&typeof identity?.resolve==="function"&&
  [readHead,authorize,createReviewer,readAuthor,now].every(f=>typeof f==="function")&&Number.isInteger(maxSessions)&&maxSessions>=1&&maxSessions<=100);
 const sessions=new Map();
 // A closed or invalidated session stays tombstoned for this process; no reentry via refreshed token.
 const dead=new Set();
 const key=a=>a.userId+"/"+a.sessionId;
 const scope=(g,a,role,head,t,cmd)=>exact(g,"action,active,expiresAt,grantedAt,head,id,mandate,page,proposal,role,sessionId,userId")&&
  g.action===cmd.action&&g.page===(cmd.page??null)&&g.proposal===(cmd.id??null)&&g.mandate===(cmd.mandate??null)&&
  uuid(g.id)&&g.active===true&&g.role===role&&g.head===head&&g.userId===a.userId&&g.sessionId===a.sessionId&&
  Number.isSafeInteger(g.grantedAt)&&Number.isSafeInteger(g.expiresAt)&&g.grantedAt<=t&&t<g.expiresAt;
 const context=async(bearer,cmd)=>{
  const a=await identity.resolve(bearer);
  check(uuid(a.userId)&&uuid(a.sessionId)&&a.aal==="aal2"&&a.authorization==="not_evaluated"&&
   ((a.role==="administrator"&&a.eligibleFor?.length===1&&a.eligibleFor[0]==="author")||
    (["researcher","coordinator"].includes(a.role)&&a.eligibleFor?.length===1&&a.eligibleFor[0]==="reviewer")));
  const role=a.eligibleFor[0],head=await readHead(repository),t=now();
  check(sha(head)&&Number.isSafeInteger(t));validate(cmd,role);
  const g=await authorize(Object.freeze({userId:a.userId,sessionId:a.sessionId,role,head,
   proposal:cmd.id??null,mandate:cmd.mandate??null,action:cmd.action,page:cmd.page??null}));
  const stamp=now();check(Number.isSafeInteger(stamp)&&scope(g,a,role,head,stamp,cmd));
  return {actor:a,role,head,grant:Object.freeze({...g})};
 };
 const stable=(a,b)=>same(a.actor,b.actor)&&a.role===b.role&&a.head===b.head&&a.grant.id===b.grant.id&&
   a.grant.grantedAt===b.grant.grantedAt&&a.grant.expiresAt===b.grant.expiresAt;
 async function close(k,s){
  dead.add(k);sessions.delete(k);
  if(s?.handler){try{await s.handler({action:"logout"});}catch{/* local session is already closed */}}
 }
 async function dispatch(input){
  let s,k,claimed=false,started=false;
  try{
   check(exact(input,"bearer,command")&&typeof input.bearer==="string"&&input.bearer.length>0&&input.bearer.length<=16384);
   const bearer=input.bearer,cmd=structuredClone(input.command);
   // Authorize close by identity alone; revocation need not block local session cleanup.
   const initial=await identity.resolve(bearer);check(uuid(initial?.userId)&&uuid(initial?.sessionId));k=key(initial);
   if(exact(cmd,"action")&&cmd.action==="logout"){
    s=sessions.get(k);check(!s?.busy&&(!s?dead.size+sessions.size<maxSessions:true));
    await close(k,s);return {closed:true};
   }
   check(!dead.has(k));
   s=sessions.get(k);
   if(s){check(!s.busy);s.busy=true;claimed=true;}
   else{
    check(sessions.size+dead.size<maxSessions);
    s={busy:true,writes:new Set()};sessions.set(k,s);claimed=true;
   }
   const ctx=await context(bearer,cmd);check(key(ctx.actor)===k&&same(initial,ctx.actor));
   if(s.uncertain)check(!["save","write"].includes(cmd.action));
   if(s.ctx)check(stable(s.ctx,ctx));
   else{s.ctx=ctx;if(ctx.role==="reviewer"){
     // Provider receives only a revalidated per-request context, never browser role/identity.
     s.handler=await createReviewer({authorize:async()=>{
      check(s.live&&s.busy);
      const live=await context(s.live.bearer,s.live.cmd);
      check(stable(s.ctx,live));
      return Object.freeze({userId:live.actor.userId,sessionId:live.actor.sessionId,aal:"aal2",role:"reviewer",bearer:s.live.bearer});
     }});
     check(typeof s.handler==="function");
    }}
   s.live={bearer,cmd};
   check(stable(ctx,await context(bearer,cmd)));
   if(cmd.action==="write"){
    check(s.writes.size<100&&!s.writes.has(cmd.attempt));
    s.writes.add(cmd.attempt);started=true;
   }
   const result=ctx.role==="author"?await readAuthor({bearer,identity:ctx.actor,head:ctx.head}):await s.handler(cmd);
   check(stable(ctx,await context(bearer,cmd)));
   return result;
  }catch{
   // No automatic retry: any write dispatched may have committed.
   if(claimed&&k){
    if(started){s.uncertain=true;}
    else if(s.uncertain){/* preserve read-only recovery; every request still revalidates */}
    else await close(k,s);
   }
   throw Error(started?"TRANSPORT_WRITE_UNCONFIRMED":"TRANSPORT_BLOCKED");
  }finally{if(claimed&&s){s.live=null;s.busy=false;}}
 }
 return Object.freeze({dispatch});
}
module.exports={createAuthenticatedTransport};
