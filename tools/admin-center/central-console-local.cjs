"use strict";
const {verifyActor}=require("../content-review/gate.cjs");
const modules=new Map([
  ["author",["mine","Minhas propostas","Autor",["inspect","submit","edit","save"]]],
  ["reviewer",["review","Propostas para revisão","Revisor",["inspect","decide"]]],
  ["executor",["execution","Execuções autorizadas","Executor",["inspect","simulate"]]],
  ["reconciler",["reconciliation","Reconciliações","Reconciliador",["inspect","record"]]],
  ["manager",["management","Gestão de responsáveis","Gestor",["appoint","revoke","confirm"]]]
]);
const deny=()=>{throw Error("CENTRAL_BLOCKED");};
function createSession({mode,role,actor,handler}){
  if(mode!=="local-test"||!modules.has(role)||typeof handler!=="function")deny();
  const initial=verifyActor(actor()),[section,title,profile,actions]=modules.get(role);
  function check(){
    const current=verifyActor(actor());
    if(current.userId!==initial.userId||current.sessionId!==initial.sessionId)deny();
  }
  let busy=false,closed=false;
  return async cmd=>{
    if(busy||closed||!cmd||typeof cmd!=="object"||Array.isArray(cmd))deny();
    busy=true;
    try{
      if(cmd.action==="logout"&&Object.keys(cmd).length===1){
        closed=true;await handler({action:"logout"});return {closed:true};
      }
      check();
      const {page,...body}=cmd;
      const overview=page==="home",history=page==="history";
      if(!overview&&!history&&page!==section)deny();
      if(body.action==="list"&&Object.keys(body).length===1){
        const {items,people,editor}=await handler(body);
        check();
        const visible=items.filter(x=>x.status!=="blocked");
        const pending=x=>role==="author"?(x.status==="draft"||x.editable===true):role==="reviewer"?x.status==="pending":
          role==="executor"?x.available:role==="manager"?["active","scheduled"].includes(x.status):
          ["interrupted","failed"].includes(x.status);
        const work=visible.filter(pending);
        const past=visible.filter(x=>role==="manager"||!["draft","pending","missing"].includes(x.status));
        const result={section,title,profile,total:visible.length,work:work.length,history:past.length};
        if(overview)return result;
        if(history)return {...result,items:past.map(({ticket,...item})=>item)};
        return {...result,editor:role==="author"&&editor===true,items:["author","manager"].includes(role)?visible:work,...(people?{people}:{})};
      }
      if(overview||history||!actions.includes(body.action))deny();
      const result=await handler(body);check();return result;
    }finally{busy=false;}
  };
}
module.exports={createSession};
