const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,fn,cls)=>{const e=el("button",text,cls);e.type="button";e.onclick=fn;return e;};
const labels={not_observed:"Sem reserva observada",reserved:"Reserva registrada",claimed:"Confirmação pendente",recorded:"Decisão registrada"};
const reasons={approve:{verified_content:"Conteúdo conferido"},return:{changes_required:"Ajustes necessários",missing_evidence:"Faltam evidências"},reject:{invalid_content:"Conteúdo inválido",policy_conflict:"Incompatibilidade com as normas"}};
const decisions={approve:"Aprovar",return:"Devolver",reject:"Rejeitar"},results={approve:"Aprovada",return:"Devolvida",reject:"Rejeitada"};
let key="",generation=0,busy=false,items=[],selected,expiry,sessionTimer,clock=0;
const uncertain=new Set();
const dialog=document.querySelector("dialog"),detail=$("detail");
function clear(){
 clearTimeout(expiry);if(dialog.open)dialog.close();$("summary").textContent="";$("confirm").onclick=null;
 detail.replaceChildren();selected=null;
}
function exit(message){
 generation++;key="";busy=false;clear();clearTimeout(sessionTimer);items=[];$("queue").replaceChildren();$("total").textContent="";
 $("workspace").hidden=$("refresh").hidden=$("exit").hidden=true;$("login").hidden=false;$("key").value="";
 $("status").textContent=message;$("key").focus();
}
function heading(title){
 const h=el("h2",title);h.id="heading";detail.replaceChildren(h);
}
function note(s){detail.append(el("p",s,"notice"));}
function list(){
 $("total").textContent=String(items.length);$("queue").replaceChildren();
 for(const row of items){
  const b=button("",()=>void run(()=>open(row)));
  b.setAttribute("aria-current",String(selected?.id===row.id));
  b.append(el("span",(row.kind==="news"?"Notícia":"Evento")+" · v"+row.version,"label"),el("span",row.title),el("span",labels[row.checkpoint],"meta"));
  b.disabled=busy;$("queue").append(b);
 }
 $("refresh").disabled=busy;
}
async function send(command){
 const g=generation;
 if(!key)throw Error("BLOCKED");
 const r=await fetch("/console",{method:"POST",mode:"same-origin",cache:"no-store",credentials:"omit",redirect:"error",
  headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify(command),signal:AbortSignal.timeout(12000)});
 if(g!==generation||!key||!r.ok||!r.headers.get("content-type")?.startsWith("application/json"))throw Error("BLOCKED");
 const data=await r.json();if(g!==generation||!key)throw Error("BLOCKED");return data;
}
function ref(row,action,extra={}){return {page:"received",action,id:row.id,mandate:row.mandate,...extra};}
function guard(row){return !!key&&selected?.id===row.id&&selected?.mandate===row.mandate&&Date.now()+clock<row.expiresAt;}
async function run(fn){
 if(!key||busy)return;const g=generation;busy=true;list();
 try{await fn();}
 catch{if(g===generation&&key){exit("Consulta indisponível. Entre novamente para verificar o estado registrado. Não repita uma operação incerta.");}}
 finally{if(g===generation&&key){busy=false;list();}}
}
async function refresh(){
 clear();const r=await send({action:"list",page:"received"});clock=r.now-Date.now();items=r.items;list();
 heading(items.length?"Selecione uma proposta":"Nenhuma proposta disponível");
 $("status").textContent="Fila consultada. Os estados são observações, não autorizações de escrita.";
}
function lock(row,message){
 clear();heading("Conferência necessária");note(message);
 detail.append(button("Consultar novamente",()=>void run(refresh),"primary"));detail.focus();
}
function updateRow(row,s){
 row.checkpoint=s.state;if(s.attempt)row.attempt=s.attempt;else delete row.attempt;list();
}
async function open(row){
 clear();selected=row;
 if(!guard(row)){lock(row,"A autorização expirou. Atualize a fila.");return;}
 const g0=generation;
 expiry=setTimeout(()=>{if(generation===g0&&selected===row)lock(row,"A autorização expirou. Atualize a fila.");},Math.max(1,row.expiresAt-Date.now()-clock));
 const g=generation,r=await send(ref(row,"open"));if(g!==generation||!guard(row))return;
 updateRow(row,r.checkpoint);heading(labels[r.checkpoint.state]);
 detail.append(el("p",row.title+" · versão "+row.version,"label"));
 if(["claimed","recorded"].includes(r.checkpoint.state)){
  note("O reenvio está bloqueado. Consulte somente o comprovante da tentativa registrada.");
  detail.append(button("Consultar comprovante",()=>void run(()=>read(row,r.checkpoint.attempt)),"primary"));detail.focus();return;
 }
 if(!r.view||r.view.version!==row.version)throw Error("BLOCKED");
 const v=r.view,group=el("div",undefined,"options"),body=el("div");
 function show(lang){
  for(const b of group.children)b.setAttribute("aria-pressed",String(b.lang===lang));body.replaceChildren();
  for(const x of v.content){
   const a=el("article"),h=el("h3",x.title[lang]),p=el("p",x.desc[lang]);h.lang=p.lang=lang;a.append(h,p);
   a.append(el("p",row.kind==="news"?"Imagem: "+x.image:"Data: "+x.day+" · "+x.month[lang]+" · "+x.time+" · "+x.type[lang]+" · "+(x.active?"Ativo":"Inativo")+" · "+x.material_link,"note"));
   body.append(a);
  }
  if(!v.content.length)body.append(el("p","A proposta deixa o catálogo vazio."));
 }
 for(const [lang,name] of [["pt","Português"],["en","English"],["es","Español"]]){const b=button(name,()=>show(lang));b.lang=lang;group.append(b);}
 detail.append(group,body);show("pt");
 if(r.checkpoint.state==="reserved"&&uncertain.has(r.checkpoint.attempt)){
  note("A tentativa anterior não foi confirmada. Consulte o estado; não encaminhe outra decisão nesta interface.");
  detail.append(button("Consultar estado",()=>void run(()=>open(row)),"primary"));detail.focus();return;
 }
 if(r.checkpoint.state==="not_observed"){
  detail.append(button("Reservar tentativa",()=>void run(async()=>{
   if(!guard(row))return;
   const attempt=crypto.randomUUID();detail.replaceChildren();heading("Registrando reserva");
   try{await send(ref(row,"save",{attempt,binding:v.binding}));}
   catch{if(g===generation&&guard(row))lock(row,"A reserva não foi confirmada. Consulte a fila; não reenvie a reserva.");return;}
   if(g===generation&&guard(row))await open(row);
  }),"primary"));
 }else{
  note("Reserva persistida. A primeira decisão exige nova confirmação explícita.");
  const form=el("form"),fieldset=el("fieldset"),select=el("select"),submit=el("button","Revisar decisão","primary");
  fieldset.append(el("legend","Sua decisão"));select.id="reason";select.disabled=true;select.required=true;submit.disabled=true;
  for(const [d,label] of Object.entries(decisions)){
   const l=el("label"),radio=el("input");radio.type="radio";radio.name="decision";radio.value=d;radio.required=true;
   radio.onchange=()=>{select.replaceChildren(new Option("Selecione um motivo",""));select.disabled=false;submit.disabled=true;for(const [code,name] of Object.entries(reasons[d]))select.add(new Option(name,code));};
   l.append(radio,label);fieldset.append(l);
  }
  select.onchange=()=>{submit.disabled=!select.value;};const reason=el("label","Motivo");reason.htmlFor="reason";form.append(fieldset,reason,select,submit);
  form.onsubmit=e=>{
   e.preventDefault();if(busy||!guard(row))return;
   const d=form.elements.decision.value,reasonCode=select.value;if(!Object.hasOwn(reasons[d]||{},reasonCode))return;
   $("summary").textContent=decisions[d]+" · "+row.title+" · "+reasons[d][reasonCode];
   $("confirm").onclick=()=>{if(busy||!guard(row))return;dialog.close();$("confirm").onclick=null;void run(async()=>{
    const attempt=r.checkpoint.attempt;heading("Encaminhando decisão");
    try{await send(ref(row,"write",{attempt,decision:d,reasonCode}));}
    catch{if(g===generation&&guard(row)){uncertain.add(attempt);heading("Confirmação pendente");note("A resposta não confirmou a operação. Não reenvie. Consulte o estado persistente.");detail.append(button("Consultar estado",()=>void run(()=>open(row)),"primary"));}return;}
    if(g===generation&&guard(row))await open(row);
   });};
   dialog.showModal();
  };
  detail.append(form);
 }
 detail.focus();
}
async function read(row,attempt){
 if(!guard(row))return;const r=await send(ref(row,"read",{attempt}));
 if(!guard(row))return;
 if(r.result.state==="confirmed"){
  heading(results[r.result.decision]);detail.append(el("p","Comprovante confirmado. Nenhum conteúdo foi publicado."));
  const d=el("dl",undefined,"receipt");
  for(const [k,v] of [["Proposta",row.title],["Versão",row.version],["Decisão",r.result.decisionId],["Tentativa",r.result.attempt],["Motivo",reasons[r.result.decision][r.result.reasonCode]]])d.append(el("dt",k),el("dd",String(v)));
  detail.append(d);
 }else{heading("Confirmação pendente");note(r.result.state==="not_visible"?"Ainda não há comprovante visível. A ausência não autoriza reenvio.":"A tentativa não corresponde ao registro. Solicite conferência.");detail.append(button("Consultar comprovante",()=>void run(()=>read(row,attempt)),"primary"));}
 detail.focus();
}
$("cancel").onclick=()=>dialog.close();
$("exit").onclick=()=>exit("Interface encerrada. A sessão institucional não foi revogada.");
$("refresh").onclick=()=>void run(refresh);
$("login").onsubmit=e=>{e.preventDefault();if(key||busy)return;key=$("key").value;$("key").value="";if(!key)return;
 generation++;$("login").hidden=true;$("workspace").hidden=$("refresh").hidden=$("exit").hidden=false;
 sessionTimer=setTimeout(()=>exit("Prazo local encerrado."),300000);void run(refresh);};
window.addEventListener("pagehide",()=>exit("Interface encerrada."));
