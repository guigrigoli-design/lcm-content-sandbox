/* Same-page composition; host provides existing client and controller, no exported token. */
(function(root){
 "use strict";
 root.LCMInstitutionalAdmin=Object.freeze({mount({client,controller,localProposalMode=false}){
  const section=document.getElementById("institutional-admin");
  if(!section||section.dataset.mounted==="true")throw Error("Mount unavailable");
  let ui=null,closed=false;
  const revoke=()=>{section.hidden=true;section.inert=true;ui?.invalidate();};
  const bridge=LCMInstitutionalSession.createSessionBridge({client,controller,onInvalidate:revoke});
  try{ui=LCMAdminMount.mount({sessionProvider:bridge,localProposalMode});}catch(e){bridge.close();throw e;}
  section.dataset.mounted="true";
  function synchronize(){
   if(closed)return;
   bridge.synchronize();
   const s=controller.state,allowed=s.phase==="authorized"&&s.profile?.role==="administrator";
   if(!allowed){revoke();return;}
   section.hidden=false;section.inert=false;
  }
  synchronize();
  return Object.freeze({synchronize,close(){if(closed)return;closed=true;bridge.close();revoke();}});
 }});
})(globalThis);
