"use strict";
(()=>{
  const $=id=>document.getElementById(id);
  const roles={approve:"Revisor",simulate:"Executor",reconcile:"Reconciliador"};
  const more={"data_intro.json":"Apresentação institucional","data_domains.json":"Domínios de pesquisa",
    "data_researchers.json":"Pesquisadores","data_coordinators.json":"Coordenadores","data_emeriti.json":"Pesquisadores eméritos",
    "data_publications.json":"Publicações científicas","data_theses.json":"Teses e dissertações","data_ic.json":"Iniciação científica"};
  const categories={"data_news.json":"Notícias","data_events.json":"Eventos",...more};
  const states={active:"Vigente",revoked:"Revogada",expired:"Encerrada",scheduled:"Agendada"};
  const date=t=>new Date(t).toISOString().slice(0,19).replace("T"," ")+" UTC";
  const period=m=>(m.starts===null?"Na confirmação":date(m.starts))+" até "+date(m.ends);
  const label=m=>[m.label,roles[m.role],categories[m.path]].join(" · ");
  let token="",current=null,expiry,busy=false,epoch=0;
  function clear(){
    current=null;$("actions").hidden=true;$("preview").textContent=$("heading").textContent="";
  }
  function purge(){
    clear();$("records").replaceChildren();$("person").replaceChildren();$("summary").textContent="";
    $("assign").reset();
  }
  function reset(){
    clearTimeout(expiry);epoch++;token="";purge();$("key").value="";
    $("workspace").hidden=$("logout").hidden=true;$("access").hidden=false;$("message").textContent="Sessão encerrada.";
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
        purge();
        $("message").textContent="Não foi possível confirmar. Verifique a vigência e o acesso. Atualize o histórico antes de tentar novamente.";
      }
    }finally{
      busy=false;$("workspace").inert=$("access").inert=$("logout").disabled=false;
      if(id===epoch)$(focus).focus();
    }
  }
  function append(parent,tag,text){
    const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
  }
  function render({items,people,now},message){
    purge();$("role").onchange();$("access").hidden=true;$("workspace").hidden=$("logout").hidden=false;
    $("person").add(new Option("Selecione",""));
    for(const p of people)$("person").add(new Option(p.label,p.ticket));
    $("summary").textContent="Consulta em "+date(now)+" · Total de registros — "+items.length;
    for(const m of items){
      const block=append($("records"),"article","");
      append(block,"h3",label(m));append(block,"p",states[m.status]+" · "+period(m));
      append(block,"small","Designação por "+m.issuer+" em "+date(m.issued));
      if(m.revoked!==null)append(block,"small","Revogação por "+m.revoker+" em "+date(m.revoked));
      if(["scheduled","active"].includes(m.status)){
        const b=append(block,"button","Conferir revogação");
        b.onclick=()=>run(()=>preview({action:"revoke",ticket:m.ticket}));
      }
    }
    $("message").textContent=message;
  }
  async function preview(cmd){
    clear();const m=await call(cmd);
    if(m.conflict){
      $("message").textContent="Conflito de vigência. Esta pessoa já possui uma função na categoria durante o período indicado.";return;
    }
    current=m;$("actions").hidden=false;
    $("heading").textContent=m.kind==="appoint"?"Conferir designação":"Conferir revogação";
    $("preview").textContent=label(m)+" · "+period(m)+(m.kind==="revoke"?" · A revogação tem efeito imediato.":"");
    $("confirm").textContent=m.kind==="appoint"?"Confirmar designação":"Confirmar revogação";
    $("message").textContent="Confira os dados antes de confirmar.";return "heading";
  }
  async function list(){render(await call({action:"list"}),"Histórico atualizado. A designação exige confirmação.");}
  $("access").onsubmit=e=>{e.preventDefault();run(async()=>{token=$("key").value;$("key").value="";await list();});};
  $("refresh").onclick=()=>run(list);
  $("assign").oninput=clear;
  const timestamp=id=>$(id).value?Date.parse($(id).value+"Z"):null;
  $("role").onchange=()=>{
    const select=$("path"),old=select.value;
    select.replaceChildren(new Option("Selecione",""));
    for(const [path,title] of Object.entries(categories)){
      if(!Object.hasOwn(more,path)||$("role").value==="approve")select.add(new Option(title,path));
    }
    select.value=old;
  };
  $("assign").onsubmit=e=>{
    e.preventDefault();
    const starts=timestamp("starts"),ends=timestamp("ends"),now=Date.now();
    if((starts!==null&&starts<=now)||ends<=(starts??now)){
      clear();$("message").textContent="Informe um início futuro ou deixe em branco. O término deve ser posterior ao início.";
      $("message").focus();return;
    }
    run(()=>preview({action:"appoint",person:$("person").value,role:$("role").value,path:$("path").value,starts,ends}));
  };
  $("cancel").onclick=()=>run(async()=>{await list();$("message").textContent="Operação cancelada.";});
  $("confirm").onclick=()=>run(async()=>{
    if(!current)return;
    const {challenge,kind}=current;clear();
    render(await call({action:"confirm",challenge,agree:true}),kind==="appoint"?"Designação registrada.":"Revogação registrada.");
  });
  $("logout").onclick=()=>run(async()=>{try{await call({action:"logout"});}finally{reset();$("key").focus();}});
  window.addEventListener("pagehide",reset);
})();
