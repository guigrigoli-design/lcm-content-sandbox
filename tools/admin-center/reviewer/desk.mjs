// One trusted session per instance. Its queue resolver, checkpoint store and services stay on the server.
const check=ok=>{if(!ok)throw Error("REVIEW_BLOCKED");};
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const codes={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
const shape=(x,names)=>x&&Object.keys(x).sort().join(",")===names;
export function createReviewDesk({mode,authorize,writer,reader,checkpoints=new Map(),now=Date.now}){
 check(mode==="local-test"&&typeof authorize==="function");
 let closed=false,owner,session;
 const opened=new Map(),reserved=new Map();
 async function current(){
  check(!closed);
  const s=await authorize();
  check(!closed&&s?.aal==="aal2"&&uuid(s.userId)&&uuid(s.sessionId)&&Array.isArray(s.items)&&
    typeof s.bearer==="string"&&s.bearer.length>0&&s.items.length<=100);
  owner??=s.userId; session??=s.sessionId;
  check(owner===s.userId&&session===s.sessionId);
  const seen=new Set();
  const items=s.items.map(x=>{
   check(uuid(x.id)&&uuid(x.mandate)&&!seen.has(x.id)&&["news","events"].includes(x.kind)&&
    Number.isSafeInteger(x.expiresAt)&&typeof x.revoked==="boolean"&&typeof x.title==="string"&&
    x.title.length<=260&&Number.isInteger(x.version)&&x.version>0);
   seen.add(x.id);
   const key=[owner,session,x.id,x.mandate].join("/");
   const previous=checkpoints.get(key);
   const state=x.revoked?"revoked":x.expiresAt<=now()?"expired":previous?"receipt":"ready";
   return {id:x.id,mandate:x.mandate,kind:x.kind,version:x.version,expiresAt:x.expiresAt,state,key,previous,
     title:["expired","revoked"].includes(state)?"":x.title};
  });
  return {items,bearer:s.bearer};
 }
 function active(items,m){
  const row=items.find(x=>x.id===m.id&&x.mandate===m.mandate);
  check(row&&["ready","receipt"].includes(row.state));
  return row;
 }
 return async cmd=>{
  if(cmd?.action==="logout"&&shape(cmd,"action")){
   closed=true;opened.clear();reserved.clear();return {closed:true};
  }
  const {items,bearer}=await current();
  if(cmd?.action==="list"&&shape(cmd,"action")){
   return {items:items.map(({key,previous,...item})=>item),now:now()};
  }
  const row=active(items,cmd),{key,previous,id,mandate}=row;
  if(cmd.action==="open"&&shape(cmd,"action,id,mandate")){
   if(previous)return {previous:{id,mandate,attempt:previous.attempt}};
   const view=await writer.inspect({id,mandate,bearer});
   const latest=active((await current()).items,cmd);
   check(!latest.previous&&view.id===id&&view.version===latest.version&&
    view.path==="data_"+latest.kind+".json"&&Array.isArray(view.content)&&/^[0-9a-f]{64}$/.test(view.binding));
   opened.set(key,view.binding);
   return {view:{id,version:view.version,content:view.content,binding:view.binding}};
  }
  check(attempt(cmd.attempt));
  if(cmd.action==="save"&&shape(cmd,"action,attempt,id,mandate")){
   check(!previous&&opened.has(key));
   if(checkpoints.reserve)check(checkpoints.reserve(key,cmd.attempt));
   else{
    check(!checkpoints.has(key));
    checkpoints.set(key,{attempt:cmd.attempt,sent:false});
   }
   reserved.set(key,{attempt:cmd.attempt,binding:opened.get(key)});
   opened.delete(key);
   return {saved:true};
  }
  check(previous&&previous.attempt===cmd.attempt);
  if(cmd.action==="write"&&shape(cmd,"action,attempt,binding,decision,id,mandate,reasonCode")){
   check(typeof cmd.decision==="string"&&Object.hasOwn(codes,cmd.decision)&&codes[cmd.decision].includes(cmd.reasonCode));
   const live=reserved.get(key);
   check(!previous.sent&&live?.attempt===cmd.attempt&&live.binding===cmd.binding);
   // Reserve once before awaiting the service, even on ambiguous failure.
   if(checkpoints.claim)check(checkpoints.claim(key,cmd.attempt));
   else{
    check(previous===checkpoints.get(key));
    checkpoints.set(key,{attempt:cmd.attempt,sent:true});
   }
   reserved.delete(key);
   const {action,...body}=cmd;
   const result=await writer.decide({...body,bearer});
   active((await current()).items,cmd);
   return {result};
  }
  check(cmd.action==="read"&&shape(cmd,"action,attempt,id,mandate"));
  const result=await reader.recover({id,mandate,attempt:cmd.attempt,bearer});
  active((await current()).items,cmd);
  return {result};
 };
}
