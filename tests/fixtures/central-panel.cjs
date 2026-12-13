"use strict";
const {randomUUID,createHash}=require("node:crypto");
const {pair}=require("./executor-proposal.cjs");
const {createSession}=require("../../tools/admin-center/central-console-local.cjs");
const {createExecutorConsole}=require("../../tools/admin-center/executor-console-local.cjs");
const {openLocalJournal}=require("../../tools/content-review/local-simulation-journal.cjs");
const hash=s=>createHash("sha256").update(s).digest("hex");
const deny=()=>{throw Error("NOT_AVAILABLE");};
// Synthetic submission and decision store for a single prefilled editorial draft.
async function central(t){
  const {f,config,plans}=await pair(t,true,true);
  const {actors,sim}=f,[news,event]=plans;
  const journal=openLocalJournal(f.dir,{});
  try{
    const {grant}=await sim.executorView({id:event.id,bearer:"executor"});
    if(!journal.reserve(event.digest,grant.userId,grant)||!journal.append(event.digest,1,"before_tree")||
       !journal.append(event.digest,2,"after_tree"))deny();
    journal.release(event.digest);
  }finally{journal.close();}
  let status="draft";
  f.decision.status="pending";
  const original=hash(JSON.stringify([f.q,f.history]));
  const audit=()=>sim.governance.audit({bearer:"manager"},actors.manager);
  async function assigned(){
    const rows=await audit(),now=Date.now();
    return rows.find(r=>r.role==="approve"&&r.path===news.path&&r.revoked===null&&
      r.starts<=now&&r.ends>now&&r.subject===hash(JSON.stringify(actors.reviewer.userId)))?.id;
  }
  function proposals(role){
    const ticket=randomUUID(),author=role==="author";
    let last;
    return async cmd=>{
      const old=last;last=null;
      if(cmd.action==="logout")return {closed:true};
      const appointment=author?"author":await assigned();
      const allowed=appointment&&(author||status!=="draft")&&actors.author.userId!==actors.reviewer.userId;
      const item={ticket,category:"Notícias",status,version:f.q.version};
      if(cmd.action==="list")return {items:allowed?[item]:[]};
      if(!allowed||cmd.ticket!==ticket||original!==hash(JSON.stringify([f.q,f.history]))||
        f.q.baseSha!==f.head||f.q.reviewerId!==actors.reviewer.userId)deny();
      const ready=author?status==="draft":status==="pending";
      if(cmd.action==="inspect"&&Object.keys(cmd).length===2){
        if(ready)last={challenge:randomUUID(),appointment};
        const row=JSON.parse(f.q.payload.content)[0];
        return {...item,challenge:last?.challenge,content:row};
      }
      if(!ready||!old||old.appointment!==appointment||cmd.challenge!==old.challenge||cmd.confirm!==true)deny();
      if(author&&cmd.action==="submit"&&Object.keys(cmd).length===4)status="pending";
      else if(!author&&cmd.action==="decide"&&Object.keys(cmd).length===5&&
        ["verified_content","changes_required"].includes(cmd.reason)){
        if(cmd.reason==="verified_content"){
          f.decision.status="decided";
          try{
            await sim.governance.confirmApproval({id:f.id,digest:news.digest,bearer:"reviewer"});
            status="approved";
          }catch(e){f.decision.status="pending";throw e;}
        }else{
          Object.assign(f.decision,{status:"decided",decision:"return",reasonCode:cmd.reason});status="returned";
        }
      }else deny();
      return {status};
    };
  }
  const mode="local-test";
  const handlers={
    author:proposals("author"),reviewer:proposals("reviewer"),
    executor:createExecutorConsole(config),
    reconciler:require("../../tools/admin-center/reconciliation-console-local.cjs").createConsole({
      mode,sim,bearer:"reconciler",assigned:plans.map(p=>p.digest)}),
    manager:require("../../tools/admin-center/governance-console-local.cjs").createConsole({
      mode,api:sim.governance,bearer:"manager",manager:actors.manager,
      people:["reviewer","executor","reconciler"].map((k,i)=>({userId:actors[k].userId,label:"Perfil de teste "+(i+1)})).concat({userId:randomUUID(),label:"Perfil de teste 4"})})
  };
  const profiles={};
  for(const [role,handler] of Object.entries(handlers))
    profiles[role]=createSession({mode,role,actor:()=>actors[role],handler});
  return {profiles,f,plans};
}
module.exports={central};
