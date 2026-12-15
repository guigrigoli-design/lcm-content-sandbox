"use strict";
// Shared transport response contract; no listener or state.
const {validate}=require("../../../js/content-safety.js");
const check=ok=>{if(!ok)throw Error("HTTP_BOUNDARY_BLOCKED");};
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const binding=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const decisions={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
const decision=x=>typeof x?.decision==="string"&&Object.hasOwn(decisions,x.decision)&&decisions[x.decision].includes(x.reasonCode);
const text=(x,n)=>typeof x==="string"&&x.length<=n;
const int=x=>Number.isSafeInteger(x);
const version=x=>int(x)&&x>=1&&x<=100;
const kind=x=>["news","events"].includes(x);
function project(cmd,r){
 check(r&&typeof r==="object");
 if(cmd.action==="logout"){check(exact(r,"closed")&&r.closed===true);return {closed:true};}
 if(cmd.action==="list"&&cmd.page==="mine"){
  check(exact(r,"items")&&Array.isArray(r.items)&&r.items.length<=100);
  check(r.items.every(x=>exact(x,"id,kind,state,title,version")&&uuid(x.id)&&kind(x.kind)&&version(x.version)&&
    text(x.title,260)&&["decided","in_review","submitted"].includes(x.state)));
  return r;
 }
 if(cmd.action==="list"){
  check(r.section==="received"&&r.profile==="Revisor"&&r.title==="Revisão editorial");
  if(cmd.page==="home"){check(exact(r,"checking,history,profile,section,title,work")&&
   [r.checking,r.history,r.work].every(x=>int(x)&&x>=0&&x<=100));return r;}
  check(exact(r,"items,now,profile,section,title")&&int(r.now)&&Array.isArray(r.items)&&r.items.length<=100);
  check(r.items.every(x=>(exact(x,"expiresAt,id,kind,mandate,state,title,version")||
   (cmd.page==="history"&&exact(x,"decision,expiresAt,id,kind,mandate,state,title,version")&&Object.hasOwn(decisions,x.decision)))&&
   uuid(x.id)&&uuid(x.mandate)&&kind(x.kind)&&version(x.version)&&int(x.expiresAt)&&
   ["ready","receipt"].includes(x.state)&&text(x.title,260)));
  return r;
 }
 if(cmd.action==="open"){
  if(exact(r,"previous")){const p=r.previous;check(exact(p,"attempt,id,mandate")&&p.id===cmd.id&&p.mandate===cmd.mandate&&attempt(p.attempt));return r;}
  const v=r.view;check(exact(r,"view")&&exact(v,"binding,content,id,version")&&v.id===cmd.id&&version(v.version)&&binding(v.binding)&&
   Array.isArray(v.content)&&v.content.length<=2000&&(validate("news",v.content)||validate("events",v.content)));return r;
 }
 if(cmd.action==="save"){check(exact(r,"saved")&&r.saved===true);return r;}
 check(exact(r,"result"));const v=r.result;
 if(cmd.action==="write"){check(exact(v,"attempt,decision,decisionId,id,reasonCode")&&v.id===cmd.id&&v.attempt===cmd.attempt&&
  uuid(v.decisionId)&&decision(v)&&v.decision===cmd.decision&&v.reasonCode===cmd.reasonCode);return r;}
 check(cmd.action==="read");
 if(exact(v,"mayRetry,state")){check(v.mayRetry===false&&["not_visible","unmatched"].includes(v.state));return r;}
 check(exact(v,"attempt,decidedAt,decision,decisionId,id,mayRetry,reasonCode,state")&&v.state==="confirmed"&&
  v.mayRetry===false&&v.id===cmd.id&&v.attempt===cmd.attempt&&uuid(v.decisionId)&&decision(v)&&
  typeof v.decidedAt==="string"&&Number.isFinite(Date.parse(v.decidedAt)));
 return r;
}
module.exports={project};
