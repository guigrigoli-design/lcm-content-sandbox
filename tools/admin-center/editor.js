"use strict";
(function(root){
 function mount({sessionProvider=null,localProposalMode=false}={}){
 const panel=document.getElementById("institutional-admin"),scope=panel||document;
 const $=id=>scope.querySelector("#"+(panel&&id==="status"?"lcm-admin-status":id)),connected=!!$("connected-panel");
 let app=connected?null:LCMAdmin.createCenter(root.LCMAdminFixtures),controller=null,token=null,pending=false,confirmed=null,observation=null;
 const work=$("connected-work"),institutional=connected&&!!panel,simulation=connected&&!!$("simulation-submit");
 if(localProposalMode&&(!institutional||simulation||location.protocol!=="http:"||location.hostname!=="127.0.0.1"||!location.port))throw Error("LOCAL_ONLY");
 if(institutional&&typeof sessionProvider?.getToken!=="function")throw Error("Institutional session required");
 const titles={intro:"Apresentação institucional",news:"Notícias",events:"Eventos",researchers:"Pesquisadores",
  coordinators:"Coordenadores",emeriti:"Eméritos",domains_info:"Três domínios",publications:"Publicações",
  theses:"Teses e trabalhos","ic.coords":"Orientadores de IC","ic.docs":"Documentação de IC",
  "ic.students":"Alunos de iniciação científica",governance:"Governança"};
 const labels={domain_id:"Domínio",name:"Nome",role:"Função",bio:"Biografia",lattes:"Referência Lattes",
  photo:"Fotografia",title:"Título",authors:"Autores",journal:"Periódico",year:"Ano",link:"Link HTTPS",
  type:"Tipo",researcher:"Pesquisador",file_link:"Link do trabalho",date:"Data (AAAA-MM-DD)",
  join_date:"Ingresso (AAAA-MM-DD)",description:"Descrição",image:"Imagem autorizada",desc:"Descrição",active:"Evento ativo",day:"Dia",month:"Mês",time:"Horário",material_link:"Link do material"};
 const langs={pt:"Português",en:"English",es:"Español"};
 const editable=id=>!!app&&app.sections.includes(id)&&!app.readOnly.includes(id);
 let section="intro",index=0,dirty=false,admission=null,uiEpoch=0;
 function node(tag,txt){const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt);return e;}
 function status(msg,error=false){$("status").textContent=msg;$("status").className=error?"error":"ok";}
 function select(values,value,placeholder){
  const s=node("select");if(placeholder)s.add(new Option(placeholder,""));
  for(const v of values)s.add(new Option(typeof v==="number"?LCMAdmin.DOMAIN_TITLES[v].pt:v,String(v)));
  s.value=value===undefined||value===null?"":String(value);return s;
 }
 function field(key,value,lang){
  const wrap=node("label",labels[key]||"Apresentação");let el;
  if(key==="domain_id")el=select([1,2,3],value,value===undefined?"Selecione explicitamente o domínio":null);
  else if(key==="active")el=select(["true","false"],value===undefined?"false":String(value));
  else if(key==="type"&&section==="theses")el=select(["Tese","Dissertação","TCC"],value,value===undefined?"Selecione o tipo":null);
  else if(key==="photo"||key==="image"){
   const a=app.assets();const all=key==="image"?(section==="news"?a.news:a.domains):section.startsWith("ic.")?a.ic:a.members;
   el=select([...new Set([...(value?[value]:[]),...all])],value);
  }else{
   el=node(lang||["bio","description"].includes(key)?"textarea":"input");el.value=value??"";
   el.maxLength=key==="year"?4:key==="name"?300:12000;
   if(key==="year")el.inputMode="numeric";
   if(key==="date"||key==="join_date")el.placeholder="AAAA-MM-DD";
  }
  el.required=true;el.dataset.field=key;if(lang){el.dataset.language=lang;el.lang=lang;}
  wrap.append(el);return wrap;
 }
 function readValue(key,lang){
  const selector='[data-field="'+key+'"]'+(lang?'[data-language="'+lang+'"]':':not([data-language])');
  const el=$("fields").querySelector(selector);if(!el)throw Error("MISSING_FIELD");
  if(key==="domain_id")return el.value?Number(el.value):null;
  if(key==="active")return el.value==="true";
  if(key==="year"&&section!=="publications")return /^\d{4}$/.test(el.value)?Number(el.value):el.value;
  return el.value;
 }
 function translated(k){return ["role","bio","description","desc"].includes(k)||(["news","events"].includes(section)&&k==="title")||(section==="events"&&["month","type"].includes(k));}
 function read(){
  if(section==="intro")return Object.fromEntries(Object.keys(langs).map(l=>[l,readValue("intro",l)]));
  const out={};
  for(const k of LCMAdmin.FIELDS[section]){
   out[k]=translated(k)?
    Object.fromEntries(Object.keys(langs).map(l=>[l,readValue(k,l)])):readValue(k);
  }
  return out;
 }
 function name(row,lang="pt"){return row?.name||row?.title?.[lang]||row?.title?.pt||(typeof row?.title==="string"?row.title:"Novo registro");}
 function list(){
  if(!app)return;
  const rows=app.select(section),q=$("query").value.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
  $("records").replaceChildren();if(!Array.isArray(rows))return;
  let shown=0;rows.forEach((r,i)=>{
   const corpus=JSON.stringify(r).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
   if(q&&!corpus.includes(q))return;
   if($("domain-filter").value&&String(r.domain_id??r.id)!==$("domain-filter").value)return;
   if($("year-filter").value&&String(r.year)!==$("year-filter").value)return;
   shown++;
   const li=node("li"),b=node("button",name(r));b.type="button";b.className="record";
   b.setAttribute("aria-current",String(i===index));
   b.addEventListener("click",()=>{if(confirmDiscard()){index=i;render();}});
   li.append(b);$("records").append(li);
  });$("record-count").textContent=shown+" de "+rows.length+" registro(s)";
 }
 function fields(){
  $("fields").replaceChildren();
  if(!editable(section))return;
  if(section==="intro"){
   const texts=app.readIntro();
   for(const l of Object.keys(langs)){
    const fs=node("fieldset"),legend=node("legend",langs[l]);fs.append(legend);
    fs.append(field("intro",texts[l],l));$("fields").append(fs);
   }return;
  }
  const row=app.select(section)[index]||{};
  if(section==="domains_info")$("fields").append(node("p",LCMAdmin.DOMAIN_TITLES[row.id]?.pt+" — identificador e título imutáveis"));
  if(section==="events"&&index>=0)$("fields").append(node("p","ID: "+row.id+" (não editável)"));
  if(section==="coordinators"&&index>=0)$("fields").append(node("p","Ordem: "+row.order+" (não editável)"));
  if(["publications","theses"].includes(section)&&index>=0)$("fields").append(node("p","Downloads históricos: "+row.downloads+" (não editável)"));
  for(const k of LCMAdmin.FIELDS[section]){
   if(translated(k)){
    for(const l of Object.keys(langs)){const fs=node("fieldset");fs.append(node("legend",langs[l]));fs.append(field(k,row[k]?.[l],l));$("fields").append(fs);}
   }else $("fields").append(field(k,row[k]));
  }
 }
 function preview(){
  if(!app)return;
  $("preview").replaceChildren();const l=$("language").value;
  if(section==="intro"){
   const t=$("fields").querySelector('[data-field="intro"][data-language="'+l+'"]');
   const p=node("p",t?.value||"");p.className="multiline";p.lang=l;$("preview").append(p);return;
  }
  if(section==="governance")return;
  const r=editable(section)?read():app.select(section)[index];if(!r)return;
  const heading=section==="domains_info"?LCMAdmin.DOMAIN_TITLES[app.select(section)[index].id][l]:name(r,l);
  $("preview").append(node("h3",heading));
  const metadata=[r.year,r.join_date||r.date,r.journal,r.authors,r.researcher];
  if(r.domain_id)metadata.push(LCMAdmin.DOMAIN_TITLES[r.domain_id]?.[l]);
  $("preview").append(node("p",metadata.filter(Boolean).join(" · ")));
  for(const k of ["role","bio","description","desc"])if(r[k]){const p=node("p",r[k][l]||"");p.lang=l;$("preview").append(p);}
  if(section==="events")$("preview").append(node("p",[r.day,r.month?.[l],r.time,r.type?.[l],r.active?"Ativo (rascunho)":"Inativo (rascunho)"].filter(Boolean).join(" · ")));
 }
 function inventory(){
  const inv=app.inventory();$("inventory").replaceChildren();
  for(const d of inv.domains)$("inventory").append(node("li",d.title.pt+": "+d.researchers+" pesquisadores, "+d.publications+" publicações"));
  $("total").textContent=Object.entries(inv.counts).map(([k,v])=>(titles[k]||k)+": "+v).join(" · ");
 }
 function review(){
  if(!app)return;
  const diff=app.changes();if(dirty||diff.length){admission=null;$("admission-export").disabled=true;$("admission-result").textContent="";}
  $("revision").textContent=diff.length+" alteração(ões) no rascunho"+(dirty?" · formulário não aplicado":"");
  $("changes").replaceChildren();
  for(const d of diff)$("changes").append(node("li",titles[d.section]+" · "+(d.language?langs[d.language]:"#"+(d.index+1))+
   " · "+(d.operation==="append"?"Inclusão":"Edição")+" ("+d.fields.join(", ")+")"));
  $("export").disabled=dirty||!diff.length;
  if(connected){controller?.invalidateSubmission?.();if(simulation)$("simulation-submit").disabled=true;confirmed=null;$("connected-rehearse").disabled=true;$("connected-prepare").disabled=dirty||!diff.length||pending||!controller?.current();$("connected-result").textContent="";}
 }
 function confirmDiscard(){return !dirty||window.confirm("Descartar alterações não aplicadas do formulário?");}
 function admissionForm(){
  if(simulation){controller?.invalidateSubmission();$("simulation-submit").disabled=true;}
  const wrap=$("admission-wrap"),form=$("admission-form");wrap.hidden=section!=="ic.students"||index<0||!app.select("ic.students")[index];
  $("admission-result").textContent="";$("admission-export").disabled=true;admission=null;form.reset();
  if(wrap.hidden)return;
  const student=app.select("ic.students")[index];$("admission-student").textContent=student.name;
  $("admission-photo").replaceChildren(new Option("Selecione fotografia autorizada",""));for(const photo of app.assets().members)$("admission-photo").add(new Option(photo,photo));
  if(app.assets().members.includes(student.photo))$("admission-photo").value=student.photo;
 }
 function render(){
  if(!app)return;
  const ro=!editable(section),intro=section==="intro",gov=section==="governance";
  for(const b of scope.querySelectorAll("[data-section]"))b.setAttribute("aria-current",String(b.dataset.section===section));
  $("section-name").textContent=titles[section];$("query-wrap").hidden=intro||gov;
  $("records-wrap").hidden=intro||gov;$("editor-wrap").hidden=ro;
  $("domain-filter-wrap").hidden=!["researchers","publications","domains_info"].includes(section);
  $("year-filter-wrap").hidden=!["publications","theses","ic.docs","ic.students"].includes(section);
  $("new").hidden=ro||intro||section==="domains_info";$("reset").hidden=ro;$("preview-wrap").hidden=gov;
  $("read-only").hidden=!ro;
  $("read-only").textContent=gov?(connected?"Modo conectado: somente carregamento e preparação, sem submissão.":"Relatórios sintéticos exigem revisão humana. Não existe autenticação, convite, escrita remota ou publicação."):"Notícias e eventos são somente leitura nesta fase; não possuem editor integrado homologado.";
  dirty=false;if(!intro&&!gov&&editable(section))index=Math.max(-1,Math.min(index,app.select(section).length-1));
  if(intro)index=0;
  fields();if(!intro&&!gov)list();if(!gov)preview();inventory();review();admissionForm();status("");
 }
 for(const b of scope.querySelectorAll("[data-section]"))b.addEventListener("click",()=>{
  if(!app||b.dataset.section===section||!confirmDiscard())return;section=b.dataset.section;index=0;for(const id of ["query","domain-filter","year-filter"])$(id).value="";render();$("section-name").focus();
 });
 for(const id of ["query","domain-filter","year-filter"])$(id).addEventListener("input",list);
 $("language").addEventListener("change",preview);
 $("editor").addEventListener("input",()=>{if(!app)return;dirty=true;preview();review();});
 $("editor").addEventListener("change",()=>{if(!app)return;dirty=true;preview();review();});
 $("editor").addEventListener("submit",e=>{
  e.preventDefault();
  if(!app)return;
  try{
   const row=read();
   if(section==="intro")app.applyIntro(row);
   else if(section==="domains_info")app.edit(section,app.select(section)[index].id,row);
   else if(index<0){app.append(section,row);index=app.select(section).length-1;}
   else app.edit(section,index,row);
   render();status("Alteração aplicada ao rascunho em memória. Nada foi publicado.");
  }catch{status("Registro inválido. Confira campos, traduções, domínio, data e referências autorizadas.",true);}
 });
 $("new").addEventListener("click",()=>{
  if(!app||!confirmDiscard())return;index=-1;dirty=false;fields();list();preview();review();admissionForm();status("");
 });
 $("reset").addEventListener("click",()=>{
  if(app&&window.confirm("Restaurar esta seção ao conteúdo original?")){
   app.reset(section);index=0;render();status("Seção restaurada.");$("section-name").focus();
  }
 });
 $("reset-all").addEventListener("click",()=>{
  if(app&&window.confirm("Descartar todos os rascunhos da central?")){
   app.resetAll();section="intro";index=0;for(const id of ["query","domain-filter","year-filter"])$(id).value="";render();status("Todos os rascunhos restaurados.");$("section-name").focus();
  }
 });
 $("export").addEventListener("click",()=>{
  if(!app||dirty||connected)return;
  try{
   const report=app.exportReview(),blob=new Blob([JSON.stringify(report,null,2)+"\n"],{type:"application/json"}),
    url=URL.createObjectURL(blob),a=node("a");a.href=url;a.download="lcm-central-revisao-sintetica.json";
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status("Relatório sintético exportado. Nenhuma escrita remota.");
  }catch{status("Não existem alterações válidas para exportar.",true);}
 });
 $("admission-form").addEventListener("input",()=>{if(simulation){controller?.invalidateSubmission();$("simulation-submit").disabled=true;}admission=null;$("admission-export").disabled=true;$("admission-result").textContent="";});
 $("admission-form").addEventListener("submit",async event=>{
  event.preventDefault();if(!app)return;const version=uiEpoch;admission=null;$("admission-export").disabled=true;
  try{
   if(dirty||app.changes().length)throw Error("APPLY_OR_RESET");
   const student=app.select("ic.students")[index];
   if(connected){if(pending||!controller.current())return;confirmed=null;$("connected-rehearse").disabled=true;pending=true;work.inert=true;$("connected-load").disabled=true;try{const p=await controller.prepareAdmission({index,domain_id:Number($("admission-domain").value),role:{pt:$("admission-pt").value,en:$("admission-en").value,es:$("admission-es").value},photo:$("admission-photo").value});if(version!==uiEpoch)return;if(simulation)$("simulation-submit").disabled=!controller.available();$("admission-result").textContent="Admissão validada: "+p.history.admittedResearcher.name+" | Domínio "+p.history.admittedResearcher.domain_id+" | Digest: "+p.digest+" | Nenhum cadastro alterado.";}finally{pending=false;work.inert=work.hidden;$("connected-load").disabled=false;}return;}
   admission=LCMTransferPreview.prepareTransfer({data:app.snapshot(),assets:app.assets(),index,studentSnapshot:LCMTransferPreview.studentSnapshot(student),domain_id:Number($("admission-domain").value),role:{pt:$("admission-pt").value,en:$("admission-en").value,es:$("admission-es").value},photo:$("admission-photo").value});
   $("admission-result").textContent="Proposta sintética: alunos "+admission.counts.studentsBefore+" → "+admission.counts.studentsAfter+"; pesquisadores "+admission.counts.researchersBefore+" → "+admission.counts.researchersAfter+". Nenhuma alteração aplicada.";$("admission-export").disabled=false;
  }catch{if(version!==uiEpoch)return;$("admission-result").textContent="Proposta não preparada. Confira domínio, função, fotografia, duplicidades e descarte os demais rascunhos.";} 
 });
 $("admission-export").addEventListener("click",()=>{if(connected||!admission||dirty||app.changes().length)return;const blob=new Blob([JSON.stringify({...admission,syntheticOnly:true,kind:"ic-admission-browser-preview-v1"},null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=node("a");a.href=url;a.download="lcm-admissao-sintetica.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 window.addEventListener("beforeunload",event=>{if(dirty||app?.changes().length){event.preventDefault();event.returnValue="";}});
 if(connected){
  const msg=(s)=>{$("connected-status").textContent=s;};
  const lock=(flag)=>{pending=flag;work.inert=flag; $("connected-load").disabled=flag; $("connected-prepare").disabled=flag||dirty||!app?.changes().length||!controller?.current();};
  const clear=()=>{uiEpoch++;client?.invalidate();if(simulation)$("simulation-submit").disabled=true;observation?.clear();confirmed=null;$("connected-rehearse").disabled=true;token=null;controller?.reset();app=null;dirty=false;admission=null;work.hidden=true;work.inert=true;for(const id of ["fields","records","preview","inventory","changes"])$(id).replaceChildren();for(const id of ["total","revision","status","admission-result","connected-result","connected-revision","read-only"])$(id).textContent="";if($("connected-token"))$("connected-token").value="";$("admission-student").textContent="";$("record-count").textContent="";for(const id of ["query","domain-filter","year-filter"])$(id).value="";$("admission-wrap").hidden=true;$("admission-export").disabled=true;$("connected-prepare").disabled=true;$("admission-form").reset();$("admission-photo").replaceChildren();};
  const onAuthFailure=()=>{clear();msg("Sessão inválida. Dados e rascunhos removidos da interface.");};
  const client=localProposalMode?null:LCMAdminClient.createClient({request:LCMConnectedTransport.request,getToken:institutional?()=>sessionProvider.getToken():()=>token,onAuthFailure});
  if(localProposalMode){
   controller=LCMInstitutionalLocalClient.create({mode:"local-test",request:LCMConnectedTransport.request,getToken:()=>sessionProvider.getToken(),onAuthFailure});
   $("connected-rehearse").hidden=true;
   $("observation-heading").closest("section").hidden=true;
  }else{
   controller=LCMConnectedDraft.createConnectedDraft({client,enableSubmission:simulation});
   observation=LCMObservationPanel.mount({scope,client,canOperate:()=>!pending&&!!controller.current(),lock:()=>lock(true),unlock:()=>{lock(false);if(work.hidden)work.inert=true;}});
  }
  $("connected-load").addEventListener("click",async()=>{
   if(pending)return;if(controller.current()&&(dirty||app.changes().length)){msg("Descarte os rascunhos antes de carregar outra revisão.");return;}
   if(!institutional){token=$("connected-token").value.trim()||token;$("connected-token").value="";}
   const version=uiEpoch;lock(true);try{const s=await controller.load();if(version!==uiEpoch)return;app=s.center;section="intro";index=0;for(const id of ["query","domain-filter","year-filter"])$(id).value="";work.hidden=false;render();$("connected-revision").textContent=s.sha;msg("Revisão carregada. Somente preparação de propostas.");}catch{if(version!==uiEpoch)return;clear();msg("Não foi possível carregar a revisão. Autentique-se novamente.");}finally{lock(false);if(work.hidden)work.inert=true;}
  });
  $("connected-prepare").addEventListener("click",async()=>{
   if(pending||dirty||!controller.current())return;const version=uiEpoch;lock(true);$("connected-result").textContent="";
   try{const p=await (localProposalMode?controller.prepareEditorial():controller.prepare());if(version!==uiEpoch)return;confirmed=localProposalMode?null:p.digest;$("connected-rehearse").disabled=localProposalMode;$("connected-result").textContent="Proposta validada: "+p.path+" | Digest: "+p.digest;msg("Proposta preparada. Nenhuma submissão realizada.");}catch(e){if(version!==uiEpoch)return;if(e.message==="ONE_FILE_REQUIRED")msg("Prepare um arquivo por vez; descarte as outras alterações.");else if(e.message==="STALE_BASE")msg("Revisão desatualizada. Rascunho mantido; descarte-o antes de recarregar.");else if(controller.current())msg("Preparação não confirmada. Rascunho mantido.");}finally{lock(false);if(work.hidden)work.inert=true;}
  });
  if(!localProposalMode)$("connected-rehearse").addEventListener("click",async()=>{if(pending||dirty||!confirmed)return;if(!window.confirm("Confirmar ensaio de escrita? Nenhuma publicação será realizada."))return;const digest=confirmed,version=uiEpoch;confirmed=null;$("connected-rehearse").disabled=true;lock(true);try{const m=await controller.rehearse(digest);if(version!==uiEpoch)return;if(simulation)$("simulation-submit").disabled=!controller.available();$("connected-result").textContent="Ensaio registrado localmente: "+m.candidateDigest+" | Sem escrita remota.";msg("Ensaio concluído. Nenhuma submissão realizada.");}catch{if(version===uiEpoch&&controller.current())msg("Ensaio não confirmado. Não repita automaticamente; verifique o registro.");}finally{lock(false);if(work.hidden)work.inert=true;}});
  if(simulation)$("simulation-submit").addEventListener("click",async()=>{const a=controller.available();if(pending||dirty||!a)return;if(!window.confirm("Simular submissão de Draft PR? Nenhuma operação real será realizada."))return;const version=uiEpoch;$("simulation-submit").disabled=true;lock(true);try{const r=await controller.submit(a.digest);if(version!==uiEpoch)return;$("connected-result").textContent="Draft PR simulada nº "+r.prNumber+" | Digest: "+r.digest+" | Nenhuma publicação ou admissão efetivada.";msg("Simulação concluída.");}catch{if(version===uiEpoch&&controller.current()){$("connected-result").textContent="Submissão não confirmada | Digest: "+a.digest;msg("Submissão não confirmada. Consulte a reconciliação pelo digest; não repita automaticamente.");}}finally{lock(false);if(work.hidden)work.inert=true;}});
  $("connected-disconnect").addEventListener("click",()=>{if(pending)return;if((dirty||app?.changes().length)&&!window.confirm("Descartar os rascunhos e desconectar?"))return;clear();msg(institutional?"Central desconectada. Sessão institucional preservada.":"Sessão local encerrada.");});
  $("export").hidden=true;$("admission-export").hidden=true;$("admission-wrap").hidden=true;clear();msg(institutional?"Carregue a revisão com sua sessão institucional.":"Aguardando token fictício de homologação.");
  return Object.freeze({invalidate(){clear();msg("Acesso administrativo invalidado.");}});
 }else render();
 }
 if(document.getElementById("institutional-admin"))root.LCMAdminMount=Object.freeze({mount});else mount();
})(globalThis);