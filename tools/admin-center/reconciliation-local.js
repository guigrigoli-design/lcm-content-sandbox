"use strict";
(()=>{
  const $=id=>document.getElementById(id);
  const names={interrupted:"Execução interrompida",failed:"Falha registrada",reviewed:"Reconciliação registrada"};
  const reasons={INTERRUPTION_CONFIRMED:"Interrupção confirmada",FAILURE_CONFIRMED:"Falha confirmada"};
  const stages={reserved:"Operação reservada",before_tree:"Conferência da árvore",after_tree:"Árvore simulada",
    before_commit:"Conferência da versão",after_commit:"Versão simulada",before_ref:"Conferência da branch",
    after_ref:"Branch simulada",before_pr:"Conferência da proposta de alteração",after_pr:"Proposta de alteração simulada",
    reconciliation_required_tree:"Falha na árvore",reconciliation_required_commit:"Falha na versão",
    reconciliation_required_ref:"Falha na branch",reconciliation_required_pr:"Falha na proposta de alteração",
    reconciliation_required_complete:"Falha ao concluir"};
  const choices=document.querySelectorAll('[name="reason"]');
  let token="",current=null,expiry,busy=false,epoch=0;
  function clear(){
    current=null;$("actions").hidden=true;$("record").disabled=true;$("agree").checked=false;
    for(const r of choices)r.checked=false;
    $("history").replaceChildren();$("title").textContent="Selecione uma operação";
    $("effect").textContent=$("result").textContent="";
    for(const b of $("queue").children)b.removeAttribute("aria-current");
  }
  function reset(){
    clearTimeout(expiry);epoch++;token="";clear();$("queue").replaceChildren();
    $("summary").textContent=$("key").value="";$("workspace").hidden=$("logout").hidden=true;
    $("access").hidden=false;$("message").textContent="Sessão encerrada.";
  }
  async function call(body){
    const id=epoch;
    const response=await fetch("/console",{method:"POST",mode:"same-origin",credentials:"omit",cache:"no-store",
      redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    const result=await response.json();
    if(id!==epoch||!response.ok)throw Error("BLOCKED");
    clearTimeout(expiry);expiry=setTimeout(reset,result.expiresIn);
    return result;
  }
  async function run(fn){
    if(busy)return;
    const id=epoch;busy=true;$("workspace").inert=$("access").inert=$("logout").disabled=true;
    let focus="message";
    try{focus=await fn()||focus;}
    catch{
      if(id===epoch){
        clear();$("queue").replaceChildren();$("summary").textContent="";
        $("message").textContent="Não foi possível confirmar. Verifique o acesso e atualize a fila para consultar o resultado.";
      }
    }finally{
      busy=false;$("workspace").inert=$("access").inert=$("logout").disabled=false;
      if(id===epoch)$(focus).focus();
    }
  }
  function summary(){
    const all=Array.from($("queue").children);
    const done=all.filter(b=>b.dataset.status==="reviewed").length;
    $("summary").textContent="Pendentes · "+(all.length-done)+"   |   Registradas · "+done;
  }
  function render(m){
    clear();current=m;
    for(const b of $("queue").children)if(b.dataset.ticket===m.ticket){
      b.setAttribute("aria-current","true");b.dataset.status=m.status;
      b.querySelector("small").textContent=names[m.status];
      $("title").textContent=b.firstChild.textContent+" · "+names[m.status];
    }
    summary();
    $("effect").textContent="Último efeito registrado — "+(stages[m.lastEffect]||"nenhum");
    for(const stage of m.stages){
      const li=document.createElement("li");li.textContent=stages[stage]||"Conferência manual";$("history").append(li);
    }
    $("actions").hidden=!m.challenge;
    $("message").textContent=m.challenge?"Confira o histórico e selecione o motivo correspondente.":"Decisão registrada. A repetição permanece bloqueada.";
    if(m.reason)$("result").textContent=reasons[m.reason]+" · "+m.reviewedAt+" UTC";
    return "title";
  }
  async function list(){
    clear();$("queue").replaceChildren();
    const {items}=await call({action:"list"});
    $("access").hidden=true;$("workspace").hidden=$("logout").hidden=false;
    for(const [i,m] of items.entries()){
      const b=document.createElement("button"),s=document.createElement("small");
      b.dataset.ticket=m.ticket;b.dataset.status=m.status;
      s.textContent=names[m.status];b.append(m.category+" · "+(i+1),s);
      b.onclick=()=>run(async()=>{clear();return render(await call({action:"inspect",ticket:m.ticket}));});
      $("queue").append(b);
    }
    summary();$("message").textContent=items.length?"Selecione uma operação.":"Nenhum histórico disponível para esta sessão.";
  }
  const choice=()=>document.querySelector('[name="reason"]:checked')?.value;
  $("actions").onchange=()=>{$("record").disabled=!current?.challenge||!choice()||!$("agree").checked;};
  $("record").onclick=()=>run(async()=>{
    if(!current?.challenge||!choice()||!$("agree").checked)return;
    const {ticket,challenge}=current,reason=choice();
    if(!window.confirm($("title").textContent+" — "+reasons[reason]+". Registrar sem repetir a operação?")){
      $("agree").checked=false;$("record").disabled=true;return "agree";
    }
    clear();return render(await call({action:"record",ticket,challenge,reason,confirm:true}));
  });
  $("access").onsubmit=e=>{e.preventDefault();run(async()=>{token=$("key").value;$("key").value="";await list();});};
  $("refresh").onclick=()=>run(list);
  $("logout").onclick=()=>run(async()=>{try{await call({action:"logout"});}finally{reset();$("key").focus();}});
  window.addEventListener("pagehide",reset);
})();
