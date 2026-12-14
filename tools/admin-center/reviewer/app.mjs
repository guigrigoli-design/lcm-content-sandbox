import {createDecisionFlow} from "/panel.mjs";
const $=id=>document.getElementById(id);
function el(tag,text,cls){
 const n=document.createElement(tag);
 if(text!==undefined)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}
function button(text,fn,cls){
 const b=el("button",text,cls);
 b.type="button";b.onclick=fn;return b;
}
function facts(pairs,cls){
 const d=el("dl",undefined,cls);
 for(const [name,value] of pairs)d.append(el("dt",name),el("dd",value));
 return d;
}
const kinds={news:"Notícias",events:"Eventos"};
const states={ready:"Para revisar",receipt:"Consultar decisão",revoked:"Autorização revogada",expired:"Autorização expirada"};
const labels={approve:"Aprovar",return:"Devolver",reject:"Rejeitar"};
const results={approve:"Aprovada",return:"Devolvida",reject:"Rejeitada"};
const reasons={approve:{verified_content:"Conteúdo conferido"},return:{changes_required:"Ajustes necessários",missing_evidence:"Faltam evidências"},
 reject:{invalid_content:"Conteúdo inválido",policy_conflict:"Incompatibilidade com as normas"}};
const when=stamp=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(stamp);
export function mountReview({send,disconnect,root=document,signal,empty="Nenhuma proposta recebida"}){
 const $=id=>root.getElementById(id);
 const detail=$("detail"),dialog=root.querySelector("dialog");
 let queue=[],selected,epoch=0,clock=0,expiry,poll,active=true,busy=false;
 const announce=text=>{$("status").textContent=text;};
 function clear(){
  ++epoch;clearTimeout(expiry);
  if(dialog.open)dialog.close();
  $("summary").textContent="";$("confirm").onclick=null;
  detail.replaceChildren();selected=null;
 }
 function stop(message){
  active=false;clearInterval(poll);clear();queue=[];$("queue").replaceChildren();
  if(root!==document){disconnect();return;}
  $("workspace").hidden=$("exit").hidden=$("refresh").hidden=true;
  $("total").textContent="";$("key").value="";$("login").hidden=false;
  announce(message);disconnect();$("key").focus();
 }
 function base(title,tag="Revisão editorial"){
  const h=el("h2",title);h.id="heading";
  detail.replaceChildren(el("p",tag,"label"),h);
 }
 function lock(text){
  clear();base("Consulta indisponível");
  detail.append(el("p",text,"notice"));detail.focus();
 }
 function list(){
  $("total").textContent=queue.length;
  $("queue").replaceChildren();
  for(const row of queue){
   const b=button("",()=>open(row,true));
   b.setAttribute("aria-current",String(selected?.mandate===row.mandate));
   b.append(el("span",kinds[row.kind]+" · v"+row.version,"label"),
    el("span",row.title||states[row.state]),el("span",row.title?(results[row.decision]||states[row.state]):"Acesso encerrado","meta"));
   b.disabled=busy;$("queue").append(b);
  }
  if(root===document)$("refresh").disabled=busy;
 }
 function localExpiry(row){
  return row.expiresAt-(Date.now()+clock);
 }
 function guard(n){
  if(!active||epoch!==n)return false;
  if(selected&&localExpiry(selected)<=0){
   selected.state="expired";selected.title="";
   lock(states.expired+". Atualize a fila para verificar novas designações.");list();return false;
  }
  return true;
 }
 function receipt(snapshot){
  const r=snapshot.receipt;
  base(results[r.decision],"Comprovante de decisão");
  detail.append(el("p","Decisão confirmada. Nenhum conteúdo foi publicado."),
    facts([["Proposta",selected.title],["Versão",String(selected.version)],["Motivo",reasons[r.decision][r.reasonCode]],
     ["Decisão",r.decisionId],["Tentativa",r.attempt]],"receipt"));
  announce("Comprovante disponível para consulta.");
 }
 function recoverView(flow,s,n){
  if(!guard(n))return;
  if(s.state==="confirmed"){receipt(s);detail.focus();return;}
  base("Confirmação pendente","Recuperação da decisão");
  const text={checkpoint_failed:"Não foi possível guardar a referência. A decisão não foi enviada. Atualize a fila.",
   unconfirmed:"A resposta não chegou. Consulte o comprovante antes de qualquer outra ação.",
   not_visible:"Ainda não há registro visível. A gravação pode estar em andamento.",
   unmatched:"Esta tentativa não corresponde à decisão registrada. Solicite uma conferência ao responsável.",
   unavailable:"Não foi possível confirmar a decisão. Verifique sua autorização e consulte novamente."};
  detail.append(el("p",text[s.state]||"Verifique o resultado da tentativa.","notice"));
  if(s.canCheck)detail.append(button("Consultar comprovante",()=>consult(flow,n),"primary"));
  announce(s.canCheck?"O reenvio está bloqueado.":"A decisão não foi enviada.");detail.focus();
 }
 async function consult(flow,n){
  if(!guard(n)||busy)return;
  busy=true;list();base("Consultando comprovante…");
  try{recoverView(flow,await flow.consult(),n);}
  finally{busy=false;if(active)list();}
 }
 function content(v,flow,n){
  base(selected.title,kinds[selected.kind]+" · Versão "+v.version);
  detail.append(el("p","Autorização válida até "+when(selected.expiresAt)+" · Horário local","note"));
  const group=el("div",undefined,"options"),body=el("div");
  group.setAttribute("role","group");group.setAttribute("aria-label","Idioma do conteúdo");
  function show(lang){
   for(const b of group.children)b.setAttribute("aria-pressed",String(b.lang===lang));
   body.replaceChildren();
   if(!v.content.length)body.append(el("p","A proposta deixa o catálogo vazio.","notice"));
   v.content.forEach((x,i)=>{
    const a=el("article");
    const title=el("h3",x.title[lang]),desc=el("p",x.desc[lang]);
    title.lang=desc.lang=lang;
    a.append(el("p","Registro "+(i+1)+" de "+v.content.length,"label"),title,desc);
    a.append(facts(selected.kind==="news"?[["Imagem",x.image]]:[["Data",x.day+" · "+x.month[lang]],
     ["Horário",x.time],["Tipo",x.type[lang]],["Situação",x.active?"Ativo":"Inativo"],["Código",String(x.id)],["Material",x.material_link]]));
    body.append(a);
   });
  }
  for(const [lang,text] of [["pt","Português"],["en","English"],["es","Español"]]){
   const b=button(text,()=>show(lang));b.lang=lang;group.append(b);
  }
  show("pt");detail.append(group,body);
  const form=el("form"),fieldset=el("fieldset"),select=el("select");
  fieldset.append(el("legend","Sua decisão"));
  const submit=el("button","Revisar decisão","primary");submit.disabled=true;
  select.id="reason";select.required=true;select.disabled=true;
  const placeholder=()=>select.replaceChildren(new Option("Selecione um motivo",""));
  placeholder();
  for(const [key,text] of Object.entries(labels)){
   const label=el("label"),radio=el("input");
   radio.type="radio";radio.value=key;radio.name="decision";radio.required=true;
   radio.onchange=()=>{
    placeholder();select.disabled=false;submit.disabled=true;
    for(const [code,label] of Object.entries(reasons[key]))select.add(new Option(label,code));
   };
   label.append(radio,text);fieldset.append(label);
  }
  select.onchange=()=>{submit.disabled=!select.value;};
  const reason=el("label","Motivo");reason.htmlFor=select.id;
  form.append(fieldset,reason,select,submit);
  form.onsubmit=e=>{
   e.preventDefault();if(!guard(n)||busy)return;
   const decision=form.elements.decision.value,reasonCode=select.value;
   if(!Object.hasOwn(reasons[decision],reasonCode))return;
   $("summary").textContent=labels[decision]+" · "+selected.title+" · Versão "+v.version+" — "+reasons[decision][reasonCode]+".";
   $("confirm").onclick=async()=>{
    if(!guard(n)||busy)return;
    dialog.close();$("summary").textContent="";$("confirm").onclick=null;
    busy=true;list();base("Registrando decisão…");announce("Aguarde a confirmação.");
    try{
     const s=await flow.submit({binding:v.binding,decision,reasonCode});
     if(!guard(n))return;
     if(s.state!=="checkpoint_failed")selected.state="receipt";
     recoverView(flow,s,n);
    }finally{busy=false;if(active)list();}
   };
   dialog.showModal();
  };
  detail.append(form);
 }
 async function open(row,focus){
  if(!active||busy)return;
  clear();selected=row;const n=epoch;list();
  if(["expired","revoked"].includes(row.state)){
   base(states[row.state]);detail.append(el("p","O acesso a esta proposta foi encerrado.","notice"));
   detail.focus();return;
  }
  if(!guard(n))return;
  expiry=setTimeout(()=>guard(n),Math.min(2147483647,Math.max(1,localExpiry(row)+5)));
  const {id,mandate}=row;
  busy=true;list();base("Consultando proposta…");announce("");
  try{
   const {view,previous}=await send({action:"open",id,mandate});
   if(!guard(n))return;
   const flow=createDecisionFlow({id,mandate,previous,
    save:async x=>(await send({action:"save",...x})).saved,
    write:async x=>(await send({action:"write",...x})).result,
    read:async x=>(await send({action:"read",...x})).result});
   if(previous){busy=false;await consult(flow,n);}
   else{content(view,flow,n);if(focus)detail.focus();}
  }catch{if(active&&n===epoch)lock("Verifique a sessão, a autorização e a versão da proposta.");}
  finally{busy=false;if(active)list();}
 }
 let refreshing=false;
 async function reload(manual=false){
  if(!active||refreshing||busy)return;
  const start=epoch;refreshing=true;
  try{
   const result=await send({action:"list"});
   if(!active||epoch!==start||busy)return;
   clock=result.now-Date.now();
   const rows=result.items;
   const row=rows.find(x=>x.mandate===selected?.mandate&&x.id===selected?.id);
   const changed=JSON.stringify(rows)!==JSON.stringify(queue);
   if(!manual&&!changed)return;
   const focused=$("queue").contains(root.activeElement)?Array.from($("queue").children).indexOf(root.activeElement):-1;
   const old=selected;queue=rows;if(row)selected=row;
   if(old&&(!row||row.state!==old.state||row.version!==old.version||row.expiresAt!==old.expiresAt)){
    clear();list();
    if(row)await open(row,true);else lock("A proposta não está mais disponível para esta sessão.");
   }else{
    list();
    if(!selected&&queue.length)await open(queue.find(x=>x.state==="ready")||queue[0],false);
    else if(!queue.length)base(empty);
    else if(manual)announce("Fila atualizada.");
    else if(focused>=0&&$("queue").children[focused])$("queue").children[focused].focus({preventScroll:true});
   }
  }catch{if(active&&epoch===start)stop("Sessão indisponível. Entre novamente.");}
  finally{refreshing=false;}
 }
 $("cancel").onclick=()=>dialog.close();
 if(root===document){
 $("exit").onclick=()=>{send({action:"logout"}).catch(()=>{});stop("Sessão encerrada.");};
 $("refresh").onclick=()=>reload(true);
 $("login").hidden=true;$("workspace").hidden=$("exit").hidden=$("refresh").hidden=false;
 }
 poll=setInterval(()=>reload(),5000);
 const onhide=()=>{if(active)stop("Sessão local encerrada.");};
 if(signal)signal.addEventListener("abort",()=>{active=false;clearInterval(poll);clear();},{once:true});
 else window.addEventListener("pagehide",onhide,{once:true});
 return reload(true);
}
