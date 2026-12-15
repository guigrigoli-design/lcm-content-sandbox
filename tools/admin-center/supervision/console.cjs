"use strict";
// One trusted local issuer session per instance. No mutation commands.
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(x,s)=>x&&Object.keys(x).sort().join(",")===s;
const check=ok=>{if(!ok)throw Error("SUPERVISION_BLOCKED");};
function createSupervisionConsole({mode,authorize,read,history}){
 check(mode==="local-test"&&[authorize,read,history].every(f=>typeof f==="function"));
 let closed=false,busy=false,owner,session,visible=new Set(),cursor=null;
 async function current(){
  check(!closed);
  const s=await authorize();
  check(!closed&&s?.role==="issuer"&&s.aal==="aal2"&&uuid(s.userId)&&uuid(s.sessionId));
  owner??=s.userId;session??=s.sessionId;
  check(owner===s.userId&&session===s.sessionId);
 }
 return async cmd=>{
  if(exact(cmd,"action")&&cmd.action==="logout"){
   closed=true;visible.clear();cursor=null;return {closed:true};
  }
  check(!busy);busy=true;
  try{
   await current();
   if(exact(cmd,"action,after,limit")&&cmd.action==="list"){
    check((cmd.after===null||uuid(cmd.after)&&cmd.after===cursor)&&cmd.limit===10);
    visible.clear();cursor=null;
    const page=await read({after:cmd.after,limit:cmd.limit});
    await current();
    check(Array.isArray(page.items)&&page.items.length<=10&&(page.next===null||uuid(page.next)));
    visible=new Set(page.items.map(x=>x.id));cursor=page.next;
    return {page};
   }
   check(exact(cmd,"action,id")&&cmd.action==="history"&&uuid(cmd.id)&&visible.has(cmd.id));
   const result=await history(cmd.id);
   await current();
   check(visible.has(cmd.id));
   return {history:result};
  }catch(e){visible.clear();cursor=null;throw e;}
  finally{busy=false;}
 };
}
module.exports={createSupervisionConsole};
