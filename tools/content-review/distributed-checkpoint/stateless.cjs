"use strict";
// Stateless command service. One fresh authorization and set of adapters per invocation.
// No HTTP endpoint, session map, token cache, automatic replay or hosted destination.
const {repository}=require("../simulation-scope.cjs");
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const sha=x=>typeof x==="string"&&/^[0-9a-f]{40}$/.test(x);
const binding=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const check=x=>{if(!x)throw Error("STATELESS_BLOCKED");};
const fields=["userId","sessionId","role","domainId","aal","cutoff","createdAt"];
const same=(a,b)=>fields.every(k=>a[k]===b[k]);
const decisions={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
function validate(c,role){
 if(exact(c,"action,page")&&c.action==="list"){check(c.page===(role==="author"?"mine":"received"));return;}
 check(role==="reviewer"&&c?.page==="received"&&uuid(c.id)&&uuid(c.mandate));
 if(["open","status"].includes(c.action)){check(exact(c,"action,id,mandate,page"));return;}
 check(attempt(c.attempt));
 if(c.action==="read"){check(exact(c,"action,attempt,id,mandate,page"));return;}
 if(c.action==="save"){check(exact(c,"action,attempt,binding,id,mandate,page")&&binding(c.binding));return;}
 check(c.action==="write"&&exact(c,"action,attempt,decision,id,mandate,page,reasonCode")&&
  typeof c.decision==="string"&&Object.hasOwn(decisions,c.decision)&&decisions[c.decision].includes(c.reasonCode));
}
function createStatelessService({mode,identity,authorize,readHead,createAdapters,now=Date.now}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&typeof identity?.resolve==="function"&&
  [authorize,readHead,createAdapters,now].every(f=>typeof f==="function"));
 async function dispatch(input){
  let mutation=false;
  try{
   check(exact(input,"bearer,command")&&typeof input.bearer==="string"&&input.bearer.length>0&&input.bearer.length<=16384);
   const bearer=input.bearer,c=structuredClone(input.command);
   const actor=await identity.resolve(bearer),head=await readHead(repository);
   check(uuid(actor?.userId)&&uuid(actor.sessionId)&&actor.aal==="aal2"&&actor.authorization==="not_evaluated"&&sha(head)&&
    ((actor.role==="administrator"&&actor.eligibleFor?.length===1&&actor.eligibleFor[0]==="author")||
     (["researcher","coordinator"].includes(actor.role)&&actor.eligibleFor?.length===1&&actor.eligibleFor[0]==="reviewer")));
   const role=actor.eligibleFor[0];validate(c,role);
   const scope=Object.freeze({userId:actor.userId,sessionId:actor.sessionId,role,head,action:c.action,page:c.page,
    proposal:c.id??null,mandate:c.mandate??null});
   let first;
   async function verify(){
    const next=await identity.resolve(bearer);
    check(same(actor,next)&&next.authorization==="not_evaluated"&&next.eligibleFor?.length===1&&next.eligibleFor[0]===role&&await readHead(repository)===head);
    const g=await authorize(scope),t=now();
    check(exact(g,"action,active,expiresAt,grantedAt,head,id,mandate,page,proposal,role,sessionId,userId")&&
     Object.keys(scope).every(k=>scope[k]===g[k])&&g.active===true&&uuid(g.id)&&Number.isSafeInteger(t)&&
     Number.isSafeInteger(g.grantedAt)&&Number.isSafeInteger(g.expiresAt)&&g.grantedAt<=t&&t<g.expiresAt);
    if(first)check(first.id===g.id&&first.grantedAt===g.grantedAt&&first.expiresAt===g.expiresAt);
    else first=Object.freeze({...g});
    return Object.freeze({userId:actor.userId,sessionId:actor.sessionId,aal:"aal2",role});
   }
   await verify();
   // The adapter factory receives only a request-bound resolver, not a shared session.
   const server=Object.freeze({mode,repository,verifySession:async token=>{check(token===bearer);return verify();},
    readHead:async name=>{check(name===undefined||name===repository);await verify();return head;}});
   const a=await createAdapters(server);
   check([a?.loadSnapshot,a?.checkpoint?.view,a?.checkpoint?.reserve,a?.checkpoint?.status,a?.checkpoint?.decide,a?.recover].every(f=>typeof f==="function"));
   async function queue(){
    await verify();
    const snapshot=await a.loadSnapshot(Object.freeze({userId:actor.userId,sessionId:actor.sessionId,aal:"aal2",role,head}));
    check(exact(snapshot,"head,rows")&&snapshot.head===head&&Array.isArray(snapshot.rows)&&snapshot.rows.length<=500);
    const ids=new Set(),mandates=new Set(),items=[],t=now();check(Number.isSafeInteger(t));
    for(const r of snapshot.rows){
     check(exact(r,"authorId,authorSession,baseSha,decided,id,kind,mandate,reviewerId,title,version")&&
      uuid(r.id)&&!ids.has(r.id)&&uuid(r.authorId)&&uuid(r.authorSession)&&uuid(r.reviewerId)&&r.authorId!==r.reviewerId&&r.baseSha===head&&
      ["news","events"].includes(r.kind)&&Number.isSafeInteger(r.version)&&r.version>0&&typeof r.title==="string"&&r.title.length<=260&&typeof r.decided==="boolean");
     ids.add(r.id);const m=r.mandate;
     check(exact(m,"expiresAt,grantedAt,id,reviewerId,reviewerSession,revoked")&&uuid(m.id)&&!mandates.has(m.id)&&
      m.reviewerId===r.reviewerId&&uuid(m.reviewerSession)&&m.reviewerSession!==r.authorSession&&m.revoked===false&&
      Number.isSafeInteger(m.grantedAt)&&Number.isSafeInteger(m.expiresAt)&&m.grantedAt<=t&&t<m.expiresAt);
     mandates.add(m.id);
     check(role==="author"?r.authorId===actor.userId&&r.authorSession===actor.sessionId:
      r.reviewerId===actor.userId&&m.reviewerSession===actor.sessionId&&r.authorId!==actor.userId);
     items.push({id:r.id,mandate:m.id,kind:r.kind,version:r.version,title:r.title,expiresAt:m.expiresAt,decided:r.decided});
    }
    check(items.length<=100);await verify();return items;
   }
   const rows=await queue();
   const req=r=>({id:r.id,mandate:r.mandate,bearer});
   async function status(r){
    const s=await a.checkpoint.status(req(r));
    check((exact(s,"mayRetry,state")&&s.state==="not_observed"||exact(s,"attempt,mayRetry,state")&&attempt(s.attempt)&&["reserved","claimed","recorded"].includes(s.state))&&s.mayRetry===false);
    return s;
   }
   let result;
   if(c.action==="list"){
    if(role==="author")result={items:rows.map(({id,kind,version,title,decided})=>({id,kind,version,title,state:decided?"decided":"in_review"}))};
    else{
     const items=[];
     for(const row of rows){
      const s=await status(row);
      // Legacy terminal entries without a durable checkpoint are not re-opened.
      if(row.decided&&s.state==="not_observed")continue;
      check(row.decided===(s.state==="recorded"));
      const {decided,...meta}=row;
      items.push({...meta,checkpoint:s.state,...(s.attempt?{attempt:s.attempt}:{}),mayRetry:false});
     }
     result={items,now:now()};
    }
   }else{
    const r=rows.find(x=>x.id===c.id&&x.mandate===c.mandate);check(r);
    const s=await status(r),request=req(r);
    check(r.decided===(s.state==="recorded")||r.decided&&s.state==="not_observed");
    if(c.action==="status")result={checkpoint:s};
    else if(c.action==="open"){
     if(s.state==="not_observed"&&!r.decided||s.state==="reserved"&&!r.decided){
      const v=await a.checkpoint.view(request);check(exact(v,"binding,content,id,version")&&v.id===r.id&&v.version===r.version&&binding(v.binding)&&Array.isArray(v.content));
      result={view:v,checkpoint:s};
     }else{check(s.state!=="not_observed");result={checkpoint:s};}
    }else if(c.action==="save"){
     check(!r.decided&&s.state==="not_observed");mutation=true;
     result=await a.checkpoint.reserve({...request,binding:c.binding,attempt:c.attempt});
     check(exact(result,"saved")&&result.saved===true);
    }else if(c.action==="write"){
     check(!r.decided&&s.state==="reserved"&&s.attempt===c.attempt);mutation=true;
     const v=await a.checkpoint.decide({...request,attempt:c.attempt,decision:c.decision,reasonCode:c.reasonCode});
     check(exact(v,"attempt,decision,decisionId,id,reasonCode")&&v.id===c.id&&v.attempt===c.attempt&&uuid(v.decisionId)&&v.decision===c.decision&&v.reasonCode===c.reasonCode);
     result={result:v};
    }else{
     check(["claimed","recorded"].includes(s.state)&&s.attempt===c.attempt);
     const v=await a.recover({...request,attempt:c.attempt});
     check(v?.mayRetry===false&&((exact(v,"mayRetry,state")&&["not_visible","unmatched"].includes(v.state))||
      (exact(v,"attempt,decidedAt,decision,decisionId,id,mayRetry,reasonCode,state")&&v.state==="confirmed"&&v.id===c.id&&
       v.attempt===c.attempt&&uuid(v.decisionId)&&typeof v.decidedAt==="string"&&Number.isFinite(Date.parse(v.decidedAt))&&
       typeof v.decision==="string"&&Object.hasOwn(decisions,v.decision)&&decisions[v.decision].includes(v.reasonCode))));
     result={result:v};
    }
   }
   // Fresh visibility before release; compare only metadata unrelated to the requested mutation.
   const fresh=await queue();
   if(c.action==="list")check(JSON.stringify(fresh)===JSON.stringify(rows));
   else{
    const row=fresh.find(x=>x.id===c.id&&x.mandate===c.mandate),old=rows.find(x=>x.id===c.id&&x.mandate===c.mandate);
    check(row&&row.version===old.version&&row.kind===old.kind&&row.expiresAt===old.expiresAt&&
     (mutation||row.decided===old.decided));
   }
   await verify();return result;
  }catch{throw Error(mutation?"STATELESS_MUTATION_UNCONFIRMED":"STATELESS_BLOCKED");}
 }
 return Object.freeze({dispatch});
}
module.exports={createStatelessService};
