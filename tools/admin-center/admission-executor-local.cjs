"use strict";
const {randomUUID}=require("node:crypto");
const deny=()=>{throw Error("ADMISSION_BLOCKED");};
function createConsole({mode,bearer,sim,id,digest}){
  if(mode!=="local-test"||!["executor","reconciler"].includes(bearer))deny();
  const review=bearer==="reconciler",input={id,digest,bearer},ticket=randomUUID();
  const category="Migração de aluno para pesquisador";
  let pending,closed=false;
  return async cmd=>{
    if(closed)deny();
    const previous=pending;pending=null;
    const exact=(...keys)=>keys.length===Object.keys(cmd).length&&keys.every(k=>Object.hasOwn(cmd,k));
    if(cmd.action==="logout"&&exact("action")){closed=true;return {closed:true};}
    if(cmd.action==="list"&&exact("action")){
      try{
        const {status,version,reason,files}=await sim.view(input,review);
        return {items:[{ticket,category,version,status,files,reason:status==="reviewed"?reason:undefined,available:status==="missing"}]};
      }catch{return {items:[]};}
    }
    if(cmd.ticket!==ticket)deny();
    if(cmd.action==="inspect"&&exact("action","ticket")){
      const {proof,...data}=await sim.view(input,review);
      if(review?["completed","failed","interrupted"].includes(data.status):data.status==="missing")
        pending={proof,challenge:randomUUID(),reason:data.reason};
      return {ticket,category,...data,challenge:pending?.challenge};
    }
    if(!previous||cmd.confirm!==true||previous.challenge!==cmd.challenge)deny();
    if(!review&&cmd.action==="simulate"&&exact("action","ticket","challenge","confirm"))
      return sim.simulate(input,previous.proof);
    if(review&&cmd.action==="record"&&cmd.reason===previous.reason&&exact("action","ticket","challenge","confirm","reason"))
      return sim.reconcile(input,previous.proof,cmd.reason);
    deny();
  };
}
module.exports={createConsole};
