"use strict";
const {verifyActor}=require("../content-review/gate.cjs");
const modules=new Map([
  ["author",["mine","Minhas propostas","Autor",["inspect","submit","edit","save","compare","recover"]]],
  ["reviewer",["review","Propostas para revisão","Revisor",["inspect","decide"]]],
  ["executor",["execution","Execuções autorizadas","Executor",["inspect","simulate"]]],
  ["reconciler",["reconciliation","Reconciliações","Reconciliador",["inspect","record"]]],
  ["manager",["management","Gestão de responsáveis","Gestor",["appoint","revoke","confirm"]]]
]);
const deny=()=>{throw Error("CENTRAL_BLOCKED");};
function createSession({mode,role,actor,handler,admission}){
  if(mode!=="local-test"||!modules.has(role)||typeof handler!=="function")deny();
  if(admission&&!["author","reviewer"].includes(role))deny();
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
        closed=true;admission?.clear();await handler({action:"logout"});return {closed:true};
      }
      check();
      const {page,...body}=cmd;
      const overview=page==="home",history=page==="history";
      const meta={section,title,profile,...(admission?{admission:true}:{})};
      if(page==="admission"&&admission){
        if(["compare","recover"].includes(body.action)||(body.action!=="list"&&!actions.includes(body.action)))deny();
        const data=await admission.handle(body);
        check();return {...meta,...data};
      }
      admission?.clear();
      if(!overview&&!history&&page!==section)deny();
      if(body.action==="list"&&Object.keys(body).length===1){
        const {items,people,editor,totals,trace}=history&&role==="author"?await handler(body,true):await handler(body);
        if(history&&role==="author"&&trace?.length)meta.trace=trace;
        if(totals&&role==="author")meta.totals=totals;
        check();
        const visible=items.filter(x=>x.status!=="blocked");
        const pending=x=>role==="author"?(x.status==="draft"||x.editable===true):role==="reviewer"?x.status==="pending":
          role==="executor"?x.available:role==="manager"?["active","scheduled"].includes(x.status):
          ["interrupted","failed"].includes(x.status)||(x.status==="completed"&&x.files===2);
        const work=visible.filter(pending);
        const past=visible.filter(x=>role==="manager"||(!["draft","pending","missing"].includes(x.status)&&
          !(role==="reconciler"&&x.files!==undefined&&pending(x))));
        if(admission&&(overview||history)){
          const {items}=await admission.handle({action:"list"});
          admission.clear();check();
          past.push(...items.filter(x=>!["draft","pending"].includes(x.status)));
          meta.migrations=items.filter(pending).length;
        }
        const result={...meta,total:visible.length,work:work.length,history:past.length};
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
