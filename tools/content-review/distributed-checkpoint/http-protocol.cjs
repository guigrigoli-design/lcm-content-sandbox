"use strict";
const {validate}=require("../../../js/content-safety.js");
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const binding=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const codes={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
const decision=x=>typeof x?.decision==="string"&&Object.hasOwn(codes,x.decision)&&codes[x.decision].includes(x.reasonCode);
const states=["reserved","claimed","recorded"];
const check=x=>{if(!x)throw Error("PERSISTENT_PROTOCOL_BLOCKED");};
const int=Number.isSafeInteger,kind=x=>["news","events"].includes(x);
const meta=x=>uuid(x.id)&&kind(x.kind)&&int(x.version)&&x.version>0&&typeof x.title==="string"&&x.title.length<=260;
function command(c){
 if(exact(c,"action,page")&&c.action==="list"){check(["mine","received"].includes(c.page));return;}
 check(c?.page==="received"&&uuid(c.id)&&uuid(c.mandate));
 if(["open","status"].includes(c.action)){check(exact(c,"action,id,mandate,page"));return;}
 check(attempt(c.attempt));
 if(c.action==="read"){check(exact(c,"action,attempt,id,mandate,page"));return;}
 if(c.action==="save"){check(exact(c,"action,attempt,binding,id,mandate,page")&&binding(c.binding));return;}
 check(c.action==="write"&&exact(c,"action,attempt,decision,id,mandate,page,reasonCode")&&decision(c));
}
const checkpoint=s=>s?.mayRetry===false&&((exact(s,"mayRetry,state")&&s.state==="not_observed")||
 (exact(s,"attempt,mayRetry,state")&&states.includes(s.state)&&attempt(s.attempt)));
function project(c,r){
 command(c);
 if(c.action==="list"){
  if(c.page==="mine"){
   check(exact(r,"items")&&Array.isArray(r.items)&&r.items.length<=100&&r.items.every(x=>exact(x,"id,kind,state,title,version")&&meta(x)&&["decided","in_review"].includes(x.state)));
  }else{
   check(exact(r,"items,now")&&int(r.now)&&Array.isArray(r.items)&&r.items.length<=100&&r.items.every(x=>meta(x)&&uuid(x.mandate)&&int(x.expiresAt)&&x.expiresAt>r.now&&x.mayRetry===false&&
    ((exact(x,"checkpoint,expiresAt,id,kind,mandate,mayRetry,title,version")&&x.checkpoint==="not_observed")||
     (exact(x,"attempt,checkpoint,expiresAt,id,kind,mandate,mayRetry,title,version")&&states.includes(x.checkpoint)&&attempt(x.attempt)))));
   check(new Set(r.items.map(x=>x.mandate)).size===r.items.length);
  }
  check(new Set(r.items.map(x=>x.id)).size===r.items.length);return r;
 }
 if(c.action==="status"){check(exact(r,"checkpoint")&&checkpoint(r.checkpoint));return r;}
 if(c.action==="open"){
  check(checkpoint(r?.checkpoint));const s=r.checkpoint;
  if(["claimed","recorded"].includes(s.state)){check(exact(r,"checkpoint"));return r;}
  const v=r.view;check(exact(r,"checkpoint,view")&&exact(v,"binding,content,id,version")&&v.id===c.id&&int(v.version)&&v.version>0&&binding(v.binding)&&
   Array.isArray(v.content)&&v.content.length<=2000&&(validate("news",v.content)||validate("events",v.content)));return r;
 }
 if(c.action==="save"){check(exact(r,"saved")&&r.saved===true);return r;}
 check(exact(r,"result"));const v=r.result;
 if(c.action==="write"){
  check(exact(v,"attempt,decision,decisionId,id,reasonCode")&&v.id===c.id&&v.attempt===c.attempt&&uuid(v.decisionId)&&decision(v)&&v.decision===c.decision&&v.reasonCode===c.reasonCode);return r;
 }
 check(c.action==="read"&&v?.mayRetry===false);
 if(exact(v,"mayRetry,state")){check(["not_visible","unmatched"].includes(v.state));return r;}
 check(exact(v,"attempt,decidedAt,decision,decisionId,id,mayRetry,reasonCode,state")&&v.state==="confirmed"&&v.id===c.id&&v.attempt===c.attempt&&uuid(v.decisionId)&&decision(v)&&typeof v.decidedAt==="string"&&Number.isFinite(Date.parse(v.decidedAt)));return r;
}
module.exports={command,project};
