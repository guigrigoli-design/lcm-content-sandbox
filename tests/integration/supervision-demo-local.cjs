"use strict";
const {createSupervisionConsole}=require("../../tools/admin-center/supervision/console.cjs");
const {serveSupervision}=require("../../tools/admin-center/serve-executor-local.cjs");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function fixture(){
 const now=Date.now(),state={role:"issuer",aal:"aal2",userId:uid(90),sessionId:uid(91)};
 const items=Array.from({length:12},(_,i)=>{
  const mandateState=["unassigned","active","revoked","expired"][i%4],terminal=i%4===2;
  return {id:uid(i+1),version:1,kind:i%2?"events":"news",mandate:mandateState==="unassigned"?null:uid(i+100),
   mandateState,expiresAt:mandateState==="unassigned"?null:now+60000,editorialState:terminal?"decided":"undecided",
   receiptState:terminal?"recorded":"not_observed",renewals:0,category:terminal?"terminal":mandateState==="active"?"reviewInProgress":"administrativeAttention",acknowledgement:"not_assessed"};
 });
 const dispatch=createSupervisionConsole({mode:"local-test",authorize:async()=>state,
  read:async({after,limit})=>{
   const rows=items.filter(x=>!after||x.id>after),page=rows.slice(0,limit);
   const counts={administrativeAttention:0,reviewInProgress:0,terminal:0};
   for(const row of page)counts[row.category]++;
   return {asOf:now,items:page,next:rows.length>limit?page.at(-1).id:null,counts,countsScope:"page",mayRetry:false};
  },
  history:async id=>({truncated:false,items:items.find(x=>x.id===id).mandate?[{mandate:items.find(x=>x.id===id).mandate,state:"active",grantedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString(),revokedAt:null}]:[]})
 });

 return {dispatch,state};
}
async function demo(){
 const {dispatch,state}=fixture();
 const s=await serveSupervision(dispatch);return {...s,state};
}
module.exports={demo,fixture};
if(require.main===module){
 if(!process.stdout.isTTY||process.env.CI)throw Error("INTERACTIVE_LOCAL_TEST_ONLY");
 demo().then(s=>{
  process.stdout.write("Supervisão local · Dados fictícios · Cinco minutos\n"+s.origin+"\nCódigo do emissor: "+s.keys.issuer+"\n");
  const timer=setTimeout(stop,300000);
  function stop(){clearTimeout(timer);s.close().catch(()=>{process.exitCode=1;});}
  process.once("SIGINT",stop);process.once("SIGTERM",stop);
 }).catch(()=>{console.error("Falha ao iniciar supervisão.");process.exitCode=1;});
}
