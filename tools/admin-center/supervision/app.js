"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const label={unassigned:"Sem designação",revoked:"Revogada",expired:"Expirada",not_yet_valid:"Ainda não vigente",ineligible:"Inelegível",expiring:"Próxima da expiração",active:"Vigente",
  undecided:"Pendente",decided:"Concluída",recorded:"Registrado",decision_without_receipt:"Decisão sem comprovante",not_observed:"Não observado"};
 const types={news:"Notícia",events:"Evento",unknown:"Categoria não identificada"};
 const categories={administrativeAttention:"Atenção administrativa",reviewInProgress:"Em revisão",terminal:"Decisões definitivas"};
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const date=t=>t===null?"Não se aplica":new Date(t).toISOString().replace("T"," ").replace(/\.\d{3}Z$/," UTC");
 let token="",page=null,epoch=0,busy=false,timer,returnFocus;
 function clearHistory(){ $("history").hidden=true;$("history-items").replaceChildren();$("history-note").textContent="";returnFocus=null; }
 function clear(){page=null;clearHistory();$("items").replaceChildren();$("counts").replaceChildren();$("stamp").textContent="";$("next").disabled=true;$("filter").value="all";}
 function reset(message="Sessão encerrada."){
  epoch++;clearTimeout(timer);token="";clear();$("key").value="";$("workspace").hidden=$("logout").hidden=true;$("login").hidden=false;$("status").textContent=message;$("key").focus();
 }
 async function call(body){
  const generation=epoch;
  const r=await fetch("/console",{method:"POST",credentials:"omit",mode:"same-origin",redirect:"error",cache:"no-store",
   headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!r.ok||generation!==epoch)throw Error("BLOCKED");
  const result=await r.json();
  if(generation!==epoch||!Number.isSafeInteger(result.expiresIn)||result.expiresIn<=0)throw Error("BLOCKED");
  clearTimeout(timer);timer=setTimeout(()=>reset("Sessão expirada."),result.expiresIn);return result;
 }
 async function run(fn){
  if(busy)return;busy=true;const generation=epoch;
  $("workspace").inert=$("login").inert=true;$("logout").disabled=true;
  try{await fn();}
  catch{if(generation===epoch)reset("Consulta indisponível. Confira o acesso e inicie uma nova sessão.");}
  finally{busy=false;$("workspace").inert=$("login").inert=false;$("logout").disabled=false;
   if(generation!==epoch)$("key").focus();else if(!$("history").hidden)$("history-title").focus();else $("page-title").focus();}
 }
 function facts(pairs){const d=el("dl");for(const [k,v] of pairs)d.append(el("dt",k),el("dd",String(v)));return d;}
 function render(){
  if(!page)return;
  $("items").replaceChildren();clearHistory();
  const rows=page.items.filter(r=>$("filter").value==="all"||r.category===$("filter").value);
  for(const r of rows){
   const a=el("article");a.append(el("h3",types[r.kind]+" · v"+r.version),el("p",r.id,"note"),
    facts([["Designação",label[r.mandateState]],["Vencimento",date(r.expiresAt)],["Editorial",label[r.editorialState]],["Comprovante",label[r.receiptState]],["Renovações",r.renewals],["Confirmação local","Não avaliada"]]));
   const b=el("button","Consultar histórico");b.type="button";b.setAttribute("aria-label","Consultar histórico da proposta "+r.id);
   b.onclick=()=>run(async()=>{
    clearHistory();const {history}=await call({action:"history",id:r.id});
    $("history-note").textContent=r.id+(history.truncated?" · Últimos 50 registros.":"");
    for(const x of history.items)$("history-items").append(facts([["Designação",x.mandate],["Estado",label[x.state]],["Início",date(x.grantedAt)],["Vencimento",date(x.expiresAt)],["Revogação",date(x.revokedAt)]]));
    if(!history.items.length)$("history-items").append(el("p","Nenhuma designação registrada."));
    returnFocus=b;$("history").hidden=false;
   });
   a.append(b);$("items").append(a);
  }
  if(!rows.length)$("items").append(el("p","Nenhuma proposta neste filtro."));
  $("status").textContent=rows.length+" proposta(s) nesta página.";
 }
 async function load(after){
  clear();const {page:result}=await call({action:"list",after,limit:10});page=result;
  $("login").hidden=true;$("workspace").hidden=$("logout").hidden=false;
  $("stamp").textContent="Fotografia de "+date(page.asOf);
  for(const [key,name] of Object.entries(categories)){const m=el("div",undefined,"metric");m.append(el("strong",page.counts[key]),el("span",name));$("counts").append(m);}
  $("next").disabled=page.next===null;$("first").disabled=after===null;render();
 }
 $("login").onsubmit=e=>{e.preventDefault();token=$("key").value;$("key").value="";run(()=>load(null));};
 $("refresh").onclick=$("first").onclick=()=>run(()=>load(null));
 $("next").onclick=()=>{const after=page?.next;if(after)run(()=>load(after));};
 $("filter").onchange=render;
 $("close-history").onclick=()=>{const b=returnFocus;clearHistory();b?.focus();};
 $("logout").onclick=()=>run(async()=>{try{await call({action:"logout"});}finally{reset();}});
 window.addEventListener("pagehide",()=>reset());
})();
