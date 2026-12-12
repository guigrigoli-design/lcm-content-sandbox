/* UI binding only for connected mode; all output rendered as text. */
(function(){
 "use strict";
 globalThis.LCMObservationPanel=Object.freeze({mount({scope=document,client,canOperate,lock,unlock}){
  const $=id=>scope.querySelector("#"+id),model=LCMObservation.createObservation({client});
  let approved=null,blocked=false,epoch=0;
  const invalidate=()=>{epoch++;model.invalidate();approved=null;$("observation-refer").disabled=true;$("observation-record").disabled=true;$("observation-result").textContent="";$("observation-decision").value="";$("observation-reason").value="";};
  const clear=()=>{invalidate();$("observation-digest").value="";$("observation-kind").value="editorial";};
  for(const id of ["observation-kind","observation-digest"])$(id).addEventListener("input",invalidate);
  for(const id of ["observation-decision","observation-reason"])$(id).addEventListener("change",()=>{$("observation-record").disabled=!approved||!$("observation-decision").value||!$("observation-reason").value||($("observation-decision").value==="refer_for_review"&&(!approved.canRefer||$("observation-reason").value!=="verified_draft"));});
  $("observation-query").addEventListener("click",async()=>{
   if(blocked||!canOperate())return;invalidate();const kind=$("observation-kind").value,digest=$("observation-digest").value.trim();
   const version=epoch;blocked=true;lock();
   try{const r=await model.observe(kind,digest);if(version!==epoch)return;$("observation-result").textContent="Evidência: "+r.report.status+" | "+(r.report.baseDrift===true?"Revisão divergente. ":"")+"Repetição automática proibida.";if(r.canDecide){approved={kind,digest,hash:r.evidenceHash,canRefer:r.canRefer};$("observation-refer").disabled=r.canRefer!==true;$("observation-result").textContent+=" | Hash: "+r.evidenceHash;}else $("observation-result").textContent+=" | Decisão não disponível.";}
   catch{if(version===epoch)$("observation-result").textContent="Evidência não confirmada. Consulte novamente antes de decidir.";}
   finally{blocked=false;unlock();}
  });
  $("observation-record").addEventListener("click",async()=>{
   if(blocked||!approved||!canOperate())return;
   const decision=$("observation-decision").value,reasonCode=$("observation-reason").value;
   if(!decision||!reasonCode||(decision==="refer_for_review"&&(approved.canRefer!==true||reasonCode!=="verified_draft")))return;
   if(!window.confirm("Registrar a decisão? Não haverá publicação nem repetição da operação."))return;
   const a=approved,version=epoch;approved=null;$("observation-refer").disabled=true;$("observation-record").disabled=true;blocked=true;lock();
   try{const r=await model.decide({kind:a.kind,digest:a.digest,decision,reasonCode,approvedEvidenceHash:a.hash});if(version!==epoch)return;$("observation-result").textContent="Decisão registrada em homologação: "+r.decision+" | ID: "+r.decisionId+" | Revisão separada obrigatória.";}
   catch{if(version===epoch)$("observation-result").textContent="Decisão não confirmada. Não repita automaticamente; consulte a evidência.";}
   finally{blocked=false;unlock();}
  });
  return Object.freeze({clear,invalidate});
 }});
})();
