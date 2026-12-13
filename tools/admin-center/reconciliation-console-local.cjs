"use strict";
const {randomUUID}=require("node:crypto");
const deny=()=>{throw Error("REVIEW_BLOCKED");};
function createConsole({mode,sim,bearer,assigned}){
  if(mode!=="local-test" || !Array.isArray(assigned) || assigned.length>100 ||
     new Set(assigned).size!==assigned.length || !assigned.every(d=>typeof d==="string" && /^[a-f0-9]{64}$/.test(d)))deny();
  const tickets=new Map(assigned.map(d=>[randomUUID(),d]));
  let pending=null,busy=false,closed=false;
  async function read(ticket){
    const digest=tickets.get(ticket);
    if(!digest)deny();
    const {path,status,stages,lastEffect,reason,reviewedAt,binding,snapshot}=await sim.reviewView({digest,bearer});
    const category=path==="data_events.json"?"Eventos":"Notícias";
    return {model:{ticket,category,status,stages,lastEffect,reason,reviewedAt},binding,snapshot,digest};
  }
  return async cmd=>{
    if(busy||closed||!cmd||typeof cmd!=="object")deny();
    const keys=(...names)=>Object.keys(cmd).length===names.length&&names.every(k=>Object.hasOwn(cmd,k));
    const old=pending;pending=null;busy=true;
    try{
      if(cmd.action==="logout"&&keys("action")){closed=true;tickets.clear();return {closed:true};}
      if(cmd.action==="list"&&keys("action")){
        const items=[];
        for(const ticket of tickets.keys()){
          try{
            const {model:{category,status}}=await read(ticket);
            items.push({ticket,category,status});
          }catch{/* Never disclose an inaccessible record. */}
        }
        return {items};
      }
      const {ticket}=cmd;
      if(cmd.action==="inspect"&&keys("action","ticket")){
        const {model,binding,snapshot,digest}=await read(ticket);
        if(["failed","interrupted"].includes(model.status)){
          const reason=model.status==="failed"?"FAILURE_CONFIRMED":"INTERRUPTION_CONFIRMED";
          pending={ticket,binding,snapshot,digest,reason,challenge:randomUUID()};
          return {...model,challenge:pending.challenge};
        }
        return model;
      }
      if(cmd.action!=="record"||!keys("action","ticket","challenge","reason","confirm")||
         !old||old.ticket!==ticket||old.challenge!==cmd.challenge||cmd.confirm!==true||cmd.reason!==old.reason)deny();
      const {binding,snapshot,digest,reason}=old;
      await sim.reconcile({digest,snapshot,bearer,reason},binding);
      return (await read(ticket)).model;
    }finally{busy=false;}
  };
}
module.exports={createConsole};
