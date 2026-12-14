import {createReviewDesk} from "./desk.mjs";
import {createDecisionFlow} from "../../content-review/review-recovery/panel.mjs";

// One capability, selected by the trusted session resolver. No client-supplied role.
export function createReviewCenter(config){
 const check=ok=>{if(!ok)throw Error("CENTER_BLOCKED");};
 const desk=createReviewDesk({...config,authorize:async()=>{
  const s=await config.authorize();
  check(s?.role==="reviewer");
  return s;
 }});
 const list=()=>desk({action:"list"});
 const identity={section:"received",profile:"Revisor",title:"Revisão editorial"};
 async function classify({id,mandate}){
  const {previous}=await desk({action:"open",id,mandate});
  check(previous);
  const deny=()=>{throw Error("READ_ONLY");};
  const flow=createDecisionFlow({id,mandate,previous,save:deny,write:deny,
   read:async x=>(await desk({action:"read",...x})).result});
  const result=await flow.consult();
  return result.state==="confirmed"?result.receipt.decision:null;
 }
 return async cmd=>{
  if(cmd.action==="logout")return desk(cmd);
  const {page,...op}=cmd;
  check(["home","received","history","checking"].includes(page));
  if(op.action!=="list"){
   check(page==="received"||(["history","checking"].includes(page)&&["open","read"].includes(op.action)));
   if(page!=="received"){
    const {items}=await list();
    check(items.some(x=>x.id===op.id&&x.mandate===op.mandate&&x.state==="receipt"));
   }
   return desk(op);
  }
  check(Object.keys(op).length===1);
  const snapshot=await list();
  const active=items=>items.filter(x=>["ready","receipt"].includes(x.state));
  if(page==="received")return {...identity,items:active(snapshot.items),now:snapshot.now};
  const outcomes=new Map();
  for(const row of snapshot.items){
   if(row.state!=="receipt")continue;
   try{
    outcomes.set(row.id+"/"+row.mandate,await classify(row));
   }catch(error){
    // A mandate may disappear between the list and opening its checkpoint.
    // Only a fresh authorized snapshot may establish that the row is no longer active.
    // If the session fails or the row is still active, fail closed.
    const fresh=await list();
    if(active(fresh.items).some(x=>x.id===row.id&&x.mandate===row.mandate))throw error;
   }
  }
  // Discard removed or expired mandates even when access changed during a receipt read.
  const current=await list(),items=active(current.items);
  const history=[],checking=[];
  for(const row of items){
   if(row.state!=="receipt")continue;
   const decision=outcomes.get(row.id+"/"+row.mandate);
   if(decision)history.push({...row,decision});
   else checking.push(row);
  }
  if(page==="home")return {...identity,work:items.filter(x=>x.state==="ready").length,
   history:history.length,checking:checking.length};
  return {...identity,items:page==="history"?history:checking,now:current.now};
 };
}
