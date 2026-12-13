"use strict";
(()=>{
 const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const names={missing:"Aguardando conferência",completed:"Simulação concluída",active:"Em andamento",
   reviewed:"Reconciliação registrada",failed:"Exige reconciliação",interrupted:"Execução interrompida",blocked:"Acesso ou versão indisponível"};
 const steps={reserved:"Operação reservada",before_tree:"Conferência da árvore",after_tree:"Árvore simulada",
   before_commit:"Conferência da versão",after_commit:"Versão simulada",before_ref:"Conferência da branch",after_ref:"Branch simulada",
   before_pr:"Conferência da proposta de alteração",after_pr:"Proposta de alteração simulada",completed:"Simulação concluída"};
 const reasons={INTERRUPTION_CONFIRMED:"Interrupção confirmada",FAILURE_CONFIRMED:"Falha confirmada"};
 function summarize(){
   const items=Array.from($("queue").children);
   const count=(...states)=>items.filter(b=>states.includes(b.dataset.status)).length;
   const groups=[["missing","aguardando conferência"],["active","em andamento"],
     ["completed","concluída","concluídas"],["failed","com falha"],["interrupted","interrompida","interrompidas"],
     ["reviewed","reconciliada","reconciliadas"],["blocked","indisponível","indisponíveis"]];
   const parts=groups.map(([state,singular,plural])=>{
     const n=count(state);
     return n?n+" "+(n===1?singular:plural||singular):"";
   }).filter(Boolean);
   const unknown=items.length-count(...groups.map(g=>g[0]));
   if(unknown)parts.push(unknown+" para conferência manual");
   $("summary").textContent=items.length?[items.length+" na fila",...parts].join(" · "):"";
 }
 function update(b,m,n){
   b.dataset.status=m.status;
   b.querySelector("small").textContent=(names[m.status]||"Indisponível")+(n?" · "+n+(n===1?" etapa":" etapas"):"")+
     (reasons[m.reason]?" · "+reasons[m.reason]:"");
 }
 let expiry,token="",busy=false,selected=null,epoch=0;
 function clear(){
   selected=null;$("actions").hidden=true;$("agree").checked=false;$("simulate").disabled=true;
   $("historyTitle").hidden=true;$("title").textContent="Selecione uma proposta";
   for(const id of ["meta","history","changes"])$(id).replaceChildren();
   for(const b of $("queue").children)b.removeAttribute("aria-current");
 }
 function reset(){
   clearTimeout(expiry);epoch++;token="";clear();$("queue").replaceChildren();summarize();$("key").value="";
   $("workspace").hidden=$("logout").hidden=true;$("access").hidden=false;$("message").textContent="Sessão encerrada.";
 }
 async function call(command){
   const id=epoch;
   const response=await fetch("/console",{method:"POST",mode:"same-origin",credentials:"omit",cache:"no-store",
     redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
     body:JSON.stringify(command),signal:AbortSignal.timeout(15000)});
   const result=await response.json();
   if(id!==epoch||!response.ok)throw Error("BLOCKED");
   clearTimeout(expiry);expiry=setTimeout(reset,result.expiresIn);
   return result;
 }
 async function run(fn){
   if(busy)return;
   busy=true;const start=epoch;
   $("workspace").inert=$("access").inert=true;$("logout").disabled=true;
   let focus="message";
   try {focus=await fn()||focus;}
   catch {if(start===epoch){clear();$("message").textContent="Não foi possível confirmar a operação. Confira o acesso e atualize a fila antes de tentar novamente.";}}
   finally {busy=false;$("workspace").inert=$("access").inert=false;$("logout").disabled=false;if(start===epoch)$(focus).focus();}
 }
 function render(m) {
   clear();selected=m;
   $("title").textContent=m.category+" · versão "+m.version;
   for(const [name,value] of [["Autoria",m.author],["Revisão",m.reviewer],["Base",m.base],["Revisão do ciclo",String(m.revision)]]) {
     const box=el("div");box.append(el("dt",name),el("dd",value));$("meta").append(box);
   }
   for(const row of m.diff){
     const pair=el("div");pair.className="pair";
     for(const [label,value] of [["Atual",row.before],["Proposto",row.after]]) {
       const box=el("div");box.append(el("b",label),document.createTextNode(value));pair.append(box);
     }
     $("changes").append(el("h3",row.field),pair);
   }
   $("historyTitle").hidden=!m.stages.length;
   for(const stage of m.stages)$("history").append(el("li",steps[stage]||"Conferência manual necessária"));
   $("actions").hidden=!(m.available&&m.challenge);
   $("message").textContent=m.status==="completed"?"Simulação concluída. Nada foi publicado. Repetição bloqueada.":
     reasons[m.reason]?reasons[m.reason]+". Repetição bloqueada.":
     m.available?"Confira a proposta antes de simular.":!m.diff.length?"Sem alterações para simular.":"Simulação bloqueada. Consulte o histórico.";
   for(const b of $("queue").children)if(b.dataset.ticket===m.ticket){
     b.setAttribute("aria-current","true");update(b,m,m.stages.length);summarize();
   }
 }
 async function list(){
   clear();$("queue").replaceChildren();summarize();
   const {items}=await call({action:"list"});
   $("workspace").hidden=$("logout").hidden=false;$("access").hidden=true;
   for(const [i,item] of items.entries()){
     const b=el("button",item.category?item.category+" · v"+item.version+" · "+(i+1):"Proposta indisponível");
     b.dataset.ticket=item.ticket;b.append(el("small"));update(b,item,item.steps);b.disabled=item.status==="blocked";
     b.onclick=()=>run(async()=>{clear();render(await call({action:"inspect",ticket:item.ticket}));return "title";});
     $("queue").append(b);
   }
   summarize();
   $("message").textContent=items.length?"Selecione uma proposta para conferir as alterações e o histórico.":"Nenhuma proposta atribuída.";
 }
 $("access").onsubmit=e=>{e.preventDefault();run(async()=>{token=$("key").value;$("key").value="";await list();});};
 $("refresh").onclick=()=>run(list);
 $("agree").onchange=()=>{$("simulate").disabled=!selected?.challenge||!$("agree").checked;};
 $("simulate").onclick=()=>run(async()=>{
   if(!selected?.challenge||!$("agree").checked)return;
   const {ticket,challenge,version}=selected;
   if(!window.confirm("Simular a versão "+version+"? Nenhum conteúdo será publicado.")){
     $("agree").checked=false;$("simulate").disabled=true;return "agree";
   }
   clear();render(await call({action:"simulate",ticket,challenge,confirm:true}));
 });
 $("logout").onclick=()=>run(async()=>{try{await call({action:"logout"});}finally{reset();$("key").focus();}});
 window.addEventListener("pagehide",reset);
})();
