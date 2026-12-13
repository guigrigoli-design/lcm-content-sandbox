"use strict";
const {createHash,randomUUID}=require("node:crypto");
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const deny=()=>{throw Error("GOVERNANCE_BLOCKED");};
const roles=["approve","simulate","reconcile"];
const {allowed}=require("../content-review/editorial-catalogs.cjs");
const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<=8640000000000000;
function createConsole({mode,api,bearer,manager,people}){
  if(mode!=="local-test"||!manager?.userId||!manager.sessionId||!Array.isArray(people)||
    !people.length||people.length>100||new Set(people.map(p=>p.userId)).size!==people.length)deny();
  const expected=Object.freeze({userId:manager.userId,sessionId:manager.sessionId});
  const members=new Map(),labels=new Map([[hash(expected.userId),"Gestor de teste"]]);
  for(const {userId,label} of people){
    if(userId===expected.userId||typeof label!=="string"||!label.trim()||label.length>80)deny();
    members.set(randomUUID(),{userId,label});labels.set(hash(userId),label);
  }
  let pending=null,busy=false,closed=false;
  const tickets=new Map();
  const audit=()=>api.audit({bearer},expected);
  function list(rows){
    const now=Date.now();
    tickets.clear();
    const items=rows.map(r=>{
      const ticket=randomUUID();
      const status=r.revoked!==null?"revoked":r.ends<=now?"expired":r.starts>now?"scheduled":"active";
      if(["active","scheduled"].includes(status))tickets.set(ticket,r.id);
      return {ticket,status,label:labels.get(r.subject)||"Identidade restrita",role:r.role,path:r.path,
        starts:r.starts,ends:r.ends,issued:r.issued,revoked:r.revoked,
        issuer:labels.get(r.issuer)||"Gestor autorizado",revoker:r.revoked===null?null:labels.get(r.revoked_by)||"Gestor autorizado"};
    }).reverse();
    return {items,people:Array.from(members,([ticket,p])=>({ticket,label:p.label})),now};
  }
  return async cmd=>{
    if(closed||busy||!cmd||typeof cmd!=="object")deny();
    busy=true;const old=pending;pending=null;
    const exact=(...keys)=>keys.length===Object.keys(cmd).length&&keys.every(k=>Object.hasOwn(cmd,k));
    try{
      if(cmd.action==="logout"&&exact("action")){closed=true;tickets.clear();return {closed:true};}
      const rows=await audit(),now=Date.now();
      if(cmd.action==="list"&&exact("action"))return list(rows);
      if(cmd.action==="confirm"&&exact("action","challenge","agree")){
        if(!old||old.challenge!==cmd.challenge||cmd.agree!==true||old.snapshot!==hash(rows))deny();
        if(old.kind==="appoint"){
          const data=old.data;
          if(data.starts!==null&&data.starts<=now)deny();
          await api.appoint({...data,starts:data.starts??now,bearer},expected);
        }else{
          if(old.ends<=now)deny();
          await api.revoke({id:old.id,bearer},expected);
        }
        return list(await audit());
      }
      const challenge=randomUUID(),snapshot=hash(rows);
      if(cmd.action==="appoint"&&exact("action","person","role","path","starts","ends")){
        const {person,role,path,starts,ends}=cmd,p=members.get(person);
        if(!p||!roles.includes(role)||!allowed(path,role)||!valid(ends)||
          (starts!==null&&(!valid(starts)||starts<=now))||ends<=(starts??now))deny();
        if(rows.some(r=>r.subject===hash(p.userId)&&r.path===path&&r.revoked===null&&
          r.starts<ends&&r.ends>(starts??now)))return {conflict:true};
        pending={kind:"appoint",challenge,snapshot,data:{subjectId:p.userId,role,path,starts,ends}};
        return {challenge,kind:"appoint",label:p.label,role,path,starts,ends};
      }
      if(cmd.action==="revoke"&&exact("action","ticket")){
        const id=tickets.get(cmd.ticket),row=rows.find(r=>r.id===id);
        if(!row||row.revoked!==null||row.ends<=now)deny();
        const {role,path,starts,ends}=row;
        pending={kind:"revoke",id,ends,challenge,snapshot};
        return {challenge,kind:"revoke",label:labels.get(row.subject)||"Identidade restrita",role,path,starts,ends};
      }
      deny();
    }finally{busy=false;}
  };
}
module.exports={createConsole};
