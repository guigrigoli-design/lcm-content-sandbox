"use strict";
(()=>{
  const $=id=>document.getElementById(id);
  const names={outdated:"Base desatualizada",projected:"Migração simulada e reconciliada",conflict:"Conflito na atualização da base",rejected:"Rejeitada",draft:"Rascunho",pending:"Em revisão",approved:"Aprovada",returned:"Devolvida para ajustes",
    missing:"Disponível para simulação",completed:"Simulação concluída",interrupted:"Execução interrompida",
    failed:"Falha registrada",reviewed:"Reconciliação registrada",active:"Vigente",scheduled:"Agendada",
    revoked:"Revogada",expired:"Encerrada"};
  const roles={approve:"Revisor",simulate:"Executor",reconcile:"Reconciliador"};
  const more={"data_intro.json":"Apresentação institucional","data_domains.json":"Domínios de pesquisa",
    "data_researchers.json":"Pesquisadores","data_coordinators.json":"Coordenadores","data_emeriti.json":"Pesquisadores eméritos",
    "data_publications.json":"Publicações científicas","data_theses.json":"Teses e dissertações","data_ic.json":"Iniciação científica"};
  const categories={"data_news.json":"Notícias","data_events.json":"Eventos",...more};
  const reasons={PAIR_CONFIRMED:"Confirmar os dois resultados",FAILURE_CONFIRMED:"Falha confirmada",INTERRUPTION_CONFIRMED:"Interrupção confirmada"};
  const stages={reserved:"Operação reservada",before_tree:"Conferência da árvore",after_tree:"Árvore simulada",
    before_commit:"Conferência da versão",after_commit:"Versão simulada",before_ref:"Conferência da branch",
    after_ref:"Branch simulada",before_pr:"Conferência da proposta",after_pr:"Proposta simulada",completed:"Simulação concluída"};
  const date=t=>new Date(t).toISOString().slice(0,19).replace("T"," ")+" UTC";
  const label=m=>m.role?[m.label,roles[m.role],categories[m.path]].join(" · "):m.category+(m.version?" · v"+m.version:"");
  const period=m=>(m.starts===null?"Na confirmação":date(m.starts))+" até "+date(m.ends);
  function add(parent,tag,text){
    const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
  }
  function button(parent,text,fn){
    const b=add(parent,"button",text);b.type="button";b.onclick=()=>run(fn);return b;
  }
  let page="home",section="",token="",generation=0,busy=false,timer;
  let panel;
  function clear(){
    panel?.abort();panel=null;
    for(const id of ["items","detail","cards","person"])$(id).replaceChildren();
    $("assign").hidden=true;$("assign").reset();$("title").textContent="";
  }
  function reset(){
    generation++;clearTimeout(timer);clear();page="home";token=section=$("key").value="";
    $("checking")?.remove();$("history").hidden=false;$("history").textContent="Histórico administrativo";
    $("profile").textContent=$("section").textContent="";
    $("logout").hidden=$("central").hidden=true;$("access").hidden=false;
    $("message").textContent="Sessão encerrada.";
  }
  async function call(body){
    const id=generation;
    const r=await fetch("/console",{method:"POST",credentials:"omit",mode:"same-origin",redirect:"error",
      cache:"no-store",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify(body.action==="logout"?body:{page,...body}),signal:AbortSignal.timeout(15000)});
    const data=await r.json();
    if(generation!==id||!r.ok)throw Error("BLOCKED");
    clearTimeout(timer);timer=setTimeout(reset,data.expiresIn);return data;
  }
  async function run(fn){
    if(busy)return;
    busy=true;const id=generation;
    $("access").inert=$("central").inert=$("logout").disabled=true;
    let focus="title";
    try{focus=await fn()||focus;}
    catch{
      if(id===generation){
        if(section==="supervision"){reset();$("message").textContent="Consulta indisponível. Confira o acesso e inicie uma nova sessão.";$("key").focus();}
        else{clear();$("message").textContent="Não foi possível confirmar. Verifique o acesso e atualize o painel para consultar o resultado.";}
        focus="message";
      }
    }finally{
      busy=false;$("access").inert=$("central").inert=$("logout").disabled=false;
      if(id===generation)$(focus).focus();else if(!$("access").hidden)$("key").focus();
    }
  }
  const fields={title:"Título",desc:"Descrição",image:"Imagem",id:"Código",active:"Ativo",day:"Dia",month:"Mês",type:"Tipo",time:"Horário",material_link:"Material",
    intro:"Apresentação",description:"Descrição",domain_id:"Domínio",name:"Nome",role:"Função",lattes:"Currículo Lattes",photo:"Fotografia",bio:"Biografia",order:"Ordem",
    authors:"Autores",journal:"Periódico",year:"Ano",link:"Link",downloads:"Downloads",researcher:"Pesquisador",file_link:"Arquivo",date:"Data",join_date:"Data de ingresso"};
  const domains=["Ciência, Tecnologia e Inovação","Preparo e Emprego","Ambiente Estratégico"];
  const sections={coords:"Orientadores",docs:"Documentos",students:"Alunos"};
  function rowsView(rows,editing,path,section,d=$("detail")){
    if(path==="data_ic.json"&&!section){
      add(d,"p","Os alunos permanecem sem domínio até a migração para pesquisadores.");
      for(const [key,title] of Object.entries(sections)){
        add(d,"h3",title);rowsView(rows[key],editing,path,key);
      }
      return;
    }
    const intro=path==="data_intro.json";
    const entries=intro?[{intro:rows}]:rows;
    for(const [i,row] of entries.entries()){
      const group=add(d,"fieldset","");group.dataset.section=section||path;
      add(group,"legend",intro?"Texto institucional":row.name||row.title?.pt||"Registro "+(i+1));
      for(const [key,value] of Object.entries(row)){
        const langs=value&&typeof value==="object"?["pt","en","es"]:[null];
        for(const lang of langs){
          const v=lang?value[lang]:value,title=(fields[key]||key)+(lang?" · "+lang.toUpperCase():"");
          const shown=intro?v.replace(/<br\s*\/?>/gi,"\n"):v;
          if(!editing||["id","order","downloads"].includes(key)||(key==="title"&&path==="data_domains.json")){
            add(group,"b",title);
            add(group,"p",key==="domain_id"?domains[v-1]:typeof v==="boolean"?(v?"Sim":"Não"):String(shown));continue;
          }
          const label=add(group,"label",title);
          const tag=key==="domain_id"?"select":["desc","description","bio","intro"].includes(key)?"textarea":"input";
          const input=add(label,tag,"");
          if(tag==="select")domains.forEach((name,j)=>input.add(new Option((j+1)+" · "+name,String(j+1))));
          input.dataset.field=key;input.dataset.language=lang||"";
          if(lang)input.lang=lang;
          if(typeof v==="boolean"){input.type="checkbox";input.checked=v;}
          else{
            if(typeof v==="number"&&tag==="input")input.type="number";
            input.value=shown;
          }
          input.oninput=()=>{
            const next=typeof v==="boolean"?input.checked:typeof v==="number"?Number(input.value):input.value;
            if(lang)value[lang]=intro?next.replace(/\n/g,"<br>"):next;else row[key]=next;
          };
        }
      }
    }
  }
  function inclusionPanel(forms){
    const entries=[],detail=$("detail");
    if(!forms?.length)return ()=>[];
    const toolbar=add(detail,"div","");toolbar.className="catalogs";
    const area=add(detail,"div","");area.id="inclusions";
    let seq=0;
    for(const form of forms)button(toolbar,"Incluir "+form.name,()=>{
      if(entries.length>=20){$("message").textContent="Inclua até 20 alterações por proposta.";return "message";}
      const group=add(area,"fieldset","");group.dataset.new=form.section;
      const legend=add(group,"legend","Nova inclusão · "+form.name);legend.tabIndex=-1;legend.id="entry"+(++seq);
      const entry={section:form.section,group,controls:[]};entries.push(entry);
      if(form.section==="ic.students")add(group,"p","O aluno será cadastrado sem domínio.");
      for(const spec of form.fields){
        const {key,type,choices}=spec;
        for(const lang of type==="languages"?["pt","en","es"]:[null]){
          const label=add(group,"label",(fields[key]||key)+(lang?" · "+lang.toUpperCase():""));
          const select=type==="select"||type==="domain";
          const input=add(label,select?"select":["bio","desc"].includes(key)?"textarea":"input","");
          input.dataset.field=key;input.dataset.language=lang||"";
          if(lang)input.lang=lang;
          if(select){
            input.add(new Option("Selecione",""));
            if(type==="domain")domains.forEach((s,i)=>input.add(new Option((i+1)+" · "+s,String(i+1))));
            else for(const s of choices)input.add(new Option(s,s));
          }else if(type!=="languages")input.type=type;
          if(key==="year"){
            if(type==="number"){input.min="1900";input.max="2100";}
            else input.pattern="[0-9]{4}";
          }
          if(key==="lattes")input.placeholder="https://lattes.cnpq.br/0000000000000000";
          if(key==="day"){input.pattern="0?[1-9]|[12][0-9]|3[01]";input.inputMode="numeric";}
          if(key==="time")input.placeholder="14:00";
          if(key==="date"||key==="join_date"){input.min="1900-01-01";input.max="2100-12-31";}
          if(type!=="checkbox")input.required=true;
          entry.controls.push({key,type,lang,input});
        }
      }
      button(group,"Descartar esta inclusão",()=>{
        entries.splice(entries.indexOf(entry),1);group.remove();
        $("message").textContent="Inclusão removida do formulário. O rascunho continua sem alterações gravadas.";
      });
      $("message").textContent="Preencha os campos e salve o rascunho. A inclusão será submetida à revisão com o catálogo.";
      return legend.id;
    });
    return ()=>{
      const result=[];
      for(const entry of entries){
        const record={};
        for(const {key,type,lang,input} of entry.controls){
          if(!input.checkValidity()||(type!=="checkbox"&&!input.value.trim())){
            input.id="missingField";
            $("message").textContent="Confira o campo "+(fields[key]||key)+(lang?" · "+lang.toUpperCase():"")+".";
            return null;
          }
          if(lang)(record[key]??={})[lang]=input.value.trim();
          else record[key]=type==="checkbox"?input.checked:["domain","number"].includes(type)?Number(input.value):input.value.trim();
        }
        result.push({section:entry.section,input:record});
      }
      return result;
    };
  }
  const issues={
    STALE_DRAFT:"Outro rascunho foi alterado. Confira as versões antes de prosseguir.",
    DUPLICATE:"Registro duplicado. Confira o catálogo e os seus rascunhos ativos.",
    TRANSFER_REQUIRED:"Vínculo já existente. Confira o fluxo de migração do aluno para pesquisador.",
    INVALID_DATE:"Confira a data informada.",INVALID_YEAR:"Confira o ano informado.",INVALID_YEAR_TYPE:"Confira o ano informado.",
    HTTPS_REQUIRED:"Informe uma referência HTTPS válida.",LATTES_HTTPS_16_REQUIRED:"Informe o endereço HTTPS do Lattes com 16 dígitos.",
    HTTPS_LATTES_REQUIRED:"Confira o endereço HTTPS do Lattes.",PHOTO_NOT_APPROVED:"Selecione uma fotografia autorizada.",
    IMAGE_NOT_APPROVED:"Selecione uma imagem autorizada."
  };
  const recoveryReasons={
    compatible:"Alteração disponível",conflict:"O cadastro vigente também mudou. Escolha qual valor manter.",
    identical:"O valor já consta no cadastro vigente.",linked:"A pessoa já consta no outro catálogo. Confira o vínculo.",
    duplicate:"Existe um cadastro com o mesmo identificador.",photo:"A fotografia perdeu a autorização.",
    identity:"O identificador mudou. Confira o registro manualmente.",missing:"Registro ausente na base atual.",
    ambiguous:"O identificador corresponde a mais de um registro."
  };
  function recoveryValue(key,value){
    if(value===null)return "Sem registro correspondente";
    if(typeof value==="object")return Object.entries(value).map(([k,v])=>
      (fields[k]||k.toUpperCase())+" · "+recoveryValue(k,v)).join("\n");
    return key==="domain_id"?domains[value-1]:String(value);
  }
  function recoveryHistory(links){
    const panel=add($("items"),"section","");panel.id="recoveries";
    add(panel,"h2","Histórico de recuperações");
    const reasons={verified_content:"Conteúdo conferido",changes_required:"Ajustes necessários",
      missing_evidence:"Faltam evidências",invalid_content:"Conteúdo inválido",policy_conflict:"Conflito com as regras"};
    function versions(box,num,rows){
      add(box,"h4","Rascunho "+num);
      const list=add(box,"ol","");
      for(const v of rows){
        const decision=v.decided&&v.status!=="unverified"?" · "+reasons[v.reason]+" em "+date(v.decided):"";
        add(list,"li","v"+v.version+" · "+date(v.saved)+" · "+(names[v.status]||"Evidência não confirmada")+decision);
      }
    }
    for(const r of links){
      const box=add(panel,"details","");
      add(box,"summary",categories[r.path]+" · Rascunho "+r.source+" v"+r.version+" → Rascunho "+r.target+" v1");
      add(box,"p",date(r.created)+" · Situação da origem ao recuperar · "+names[r.prior]);
      const list=add(box,"ul","");
      for(const selection of r.selections){
        const [section,index,field,lang,status,choice]=selection.split("|");
        const group=sections[section.slice(3)]||"Pesquisadores";
        const title=field==="addition"?"Inclusão":fields[field];
        const action=choice==="apply"?"Reaproveitada":"Mantida a base vigente";
        const reason=status==="conflict"?"Conflito":recoveryReasons[status];
        add(list,"li",group+" · registro de origem "+index+" · "+title+(lang==="-"?"":" · "+lang.toUpperCase())+" · "+reason+" · "+action);
      }
      versions(box,r.source,r.sourceVersions);versions(box,r.target,r.targetVersions);
    }
  }
  async function compareDraft(ticket){
    const m=await call({action:"compare",ticket});
    clear();$("title").textContent=label(m)+" · Recuperar alterações";
    const d=$("detail"),choices=m.changes.map(c=>c.status==="conflict"?"":"keep");
    $("message").textContent="Selecione os campos que deseja copiar para um novo rascunho. A versão anterior permanece disponível.";
    const count=add(d,"p","");count.setAttribute("role","status");
    const records={"ic.students":"Aluno","ic.coords":"Orientador","ic.docs":"Documento",researchers:"Pesquisador"};
    function update(){
      const selected=choices.filter(c=>c==="apply").length;
      count.textContent="Alterações selecionadas · "+selected+" de "+choices.length;
      save.disabled=!selected||choices.includes("");
    }
    for(const [i,c] of m.changes.entries()){
      const box=add(d,"fieldset","");box.dataset.recovery=c.status;
      const field=c.field==="addition"?"Inclusão":fields[c.field]||c.field;
      add(box,"legend",records[c.section]+" · "+c.record+" · "+field+(c.lang?" · "+c.lang.toUpperCase():""));
      add(box,"p",recoveryReasons[c.status]);
      add(box,"b","Base de origem");add(box,"p",recoveryValue(c.field,c.before));
      const pair=add(box,"div","");pair.className="pair";
      for(const [title,value] of [["Rascunho anterior",c.after],["Cadastro vigente",c.current]]){
        const cell=add(pair,"div","");add(cell,"b",title);
        cell.append(document.createTextNode(recoveryValue(c.field,value)));
      }
      if(c.status==="compatible"){
        const label=add(box,"label",""),input=add(label,"input","");input.type="checkbox";
        label.append(" Reaproveitar esta alteração");
        input.onchange=()=>{choices[i]=input.checked?"apply":"keep";update();};
      }else if(c.status==="conflict"){
        const select=add(add(box,"label","Decisão sobre o conflito"),"select","");
        for(const [name,key] of [["Selecione",""],["Manter o valor vigente","keep"],["Usar o valor do rascunho","apply"]])
          select.add(new Option(name,key));
        select.onchange=()=>{choices[i]=select.value;update();};
      }
    }
    if(!m.changes.length)add(d,"p","Não há alterações para recuperar.");
    const save=button(d,"Criar novo rascunho",async()=>{
      if(!window.confirm("Criar um novo rascunho com as alterações selecionadas?"))return "createRecovered";
      let result;
      try{
        result=await call({action:"recover",ticket,challenge:m.challenge,confirm:true,choices});
      }catch{
        save.disabled=true;
        for(const control of d.querySelectorAll("input,select"))control.disabled=true;
        $("message").textContent="Não foi possível confirmar a recuperação. Atualize o painel e confira os rascunhos antes de tentar novamente.";
        return "message";
      }
      if(result.status==="invalid"){
        m.challenge=result.challenge;
        $("message").textContent=issues[result.reason]||"Revise a combinação dos campos selecionados.";
        return "message";
      }
      if(result.status==="duplicate")return show(page,"Recuperação já registrada. Consulte o histórico. Nenhum rascunho adicional foi criado.");
      if(result.status!=="saved")throw Error("RECOVERY_UNCONFIRMED");
      return show(page,"Novo rascunho criado · versão 1. Confira o conteúdo antes de enviar para revisão.");
    });
    save.id="createRecovered";update();
    button(d,"Voltar sem criar rascunho",()=>show(page));
  }
  async function edit(cmd){
    const m=await call(cmd);clear();$("title").textContent=m.category+" · Editor trilíngue";
    $("message").textContent="Salvar cria uma versão privada. O envio para revisão exige conferência separada.";
    const collect=inclusionPanel(m.forms);
    rowsView(m.rows,true,m.path);
    const save=button($("detail"),"Salvar rascunho",async()=>{
      $("missingField")?.removeAttribute("id");
      const additions=collect();
      if(!additions)return "missingField";
      try{
        const saved=await call({action:"save",rows:m.rows,challenge:m.challenge,...(additions.length?{additions}:{})});
        if(saved.status==="outdated"){
          save.disabled=true;
          $("message").textContent="A base mudou. O texto permanece neste formulário. Copie as alterações e reabra o catálogo atualizado.";
          return "message";
        }
        if(saved.status==="invalid"){
          m.challenge=saved.challenge;
          $("message").textContent=issues[saved.reason]||"Confira os campos obrigatórios e o formato dos dados. Nada foi gravado.";
          return "message";
        }
        return await show(page,"Rascunho salvo · versão "+saved.version);
      }catch{
        $("message").textContent="Gravação não confirmada. Preserve o texto e consulte a versão atual antes de editar novamente.";
        save.disabled=true;return "message";
      }
    });
    button($("detail"),"Voltar sem salvar",()=>show(page));
  }
  async function admissionForm(ticket){
    const m=await call({action:"edit",ticket});
    clear();$("title").textContent="Migração de aluno para pesquisador";
    $("message").textContent="A ficha de aluno permanece sem domínio. Escolha o domínio e a função do futuro pesquisador.";
    const d=$("detail");
    if(m.recheck)add(d,"p","A base mudou. Confira os campos reaproveitados e envie o novo rascunho para outra revisão. A aprovação anterior não se aplica.");
    const group=add(d,"fieldset","");add(group,"legend","Novo vínculo de "+m.student.name);
    add(group,"p","Currículo Lattes · "+m.student.lattes);
    function field(title,id,options,value){
      const label=add(group,"label",title);
      const el=add(label,options?"select":"input","");el.id=id;el.required=true;
      if(options){
        el.add(new Option("Selecione",""));
        for(const [key,text] of options)el.add(new Option(text,key));
      }else el.maxLength=300;
      el.value=value||"";return el;
    }
    const domain=field("Domínio","domain",domains.map((s,i)=>[String(i+1),(i+1)+" · "+s]),m.domain_id);
    const roles=["pt","en","es"].map(lang=>{
      const el=field("Função · "+lang.toUpperCase(),"role-"+lang,null,m.role?.[lang]);el.lang=lang;return el;
    });
    const photo=field("Fotografia autorizada","portrait",m.photos.map(s=>[s,s]),m.photo);
    const save=button(d,"Salvar proposta de migração",async()=>{
      for(const el of [domain,...roles,photo]){
        if(!el.value.trim()){
          $("message").textContent="Preencha o campo "+el.parentElement.firstChild.textContent+".";
          return el.id;
        }
      }
      const role=Object.fromEntries(roles.map(el=>[el.lang,el.value.trim()]));
      try{
        const v=await call({action:"save",ticket,challenge:m.challenge,role,photo:photo.value,domain_id:Number(domain.value)});
        if(v.status==="invalid"){
          m.challenge=v.challenge;
          $("message").textContent=v.reason==="DUPLICATE_IDENTITY"?"Nome ou Lattes duplicado. Confira os dois cadastros.":"Confira a função e a fotografia.";
          return "message";
        }
        return await show(page,"Rascunho de migração salvo · versão "+v.version);
      }catch{
        save.disabled=true;$("message").textContent="Gravação não confirmada. Atualize as propostas antes de tentar novamente.";
        return "message";
      }
    });
    button(d,"Voltar sem salvar",()=>show(page));
    add(d,"h3","Ficha original de iniciação científica");
    rowsView([m.student],false,"data_ic.json","students");
    return "domain";
  }
  function migrationView(m){
    const d=$("detail"),c=m.counts;
    add(d,"p","Proposta única para os dois catálogos. A aprovação não altera o site.");
    const columns=add(d,"div","");columns.className="pair";
    const before=add(columns,"div",""),after=add(columns,"div","");
    add(before,"h3","Saída da iniciação científica · de "+c.studentsBefore+" para "+c.studentsAfter);
    add(before,"p","A ficha original fica preservada no histórico da proposta.");
    rowsView([m.student],false,"data_ic.json","students",before);
    add(after,"h3","Entrada em pesquisadores · de "+c.researchersBefore+" para "+c.researchersAfter);
    rowsView([m.admittedResearcher],false,"data_researchers.json",null,after);
  }
  async function showDesk(target,m){
    const labels={received:"Revisão editorial",history:"Histórico de decisões",checking:"Confirmações pendentes"};
    $("message").textContent="Somente propostas com autorização vigente nesta sessão. Atualize para conferir mudanças.";
    if(target==="home"){
      for(const [dest,title,value] of [["received","Propostas para revisar",m.work],["checking",labels.checking,m.checking],["history","Decisões confirmadas",m.history]]){
        const card=button($("cards"),title,()=>show(dest));add(card,"strong",String(value));
      }
      return;
    }
    const id=generation;
    const {mountReview}=await import("/app.mjs");
    if(id!==generation)return;
    $("title").textContent=labels[target];
    const host=add($("items"),"div","");host.id="review-panel";
    const root=host.attachShadow({mode:"open"});
    root.append($("review-template").content.cloneNode(true));
    root.getElementById("workspace").hidden=false;
    root.getElementById("queue-title").textContent=target==="received"?"Recebidas":target==="history"?"Confirmadas":"A consultar";
    const {signal}=panel=new AbortController();
    let initial=m;
    await mountReview({root,signal,disconnect:reset,
      empty:target==="received"?"Nenhuma proposta recebida":target==="history"?"Nenhuma decisão confirmada":"Nenhuma confirmação pendente",
      send:async op=>{
        if(signal.aborted||generation!==id)throw Error("CLOSED");
        if(op.action==="list"&&initial){const first=initial;initial=null;return first;}
        return call({...op,page:target});
      }});
  }
  const issuerStates={unassigned:"Sem designação",revoked:"Revogada",expired:"Expirada",not_yet_valid:"Ainda não vigente",
    ineligible:"Inelegível",expiring:"Próxima da expiração",active:"Vigente",undecided:"Pendente",decided:"Concluída",
    recorded:"Registrado",decision_without_receipt:"Decisão sem comprovante",not_observed:"Não observado"};
  const issuerGroups={administrativeAttention:"Atenção administrativa",reviewInProgress:"Em revisão",terminal:"Decisões definitivas"};
  function issuerFacts(parent,pairs){
    const d=add(parent,"dl","");
    for(const [k,v] of pairs){add(d,"dt",k);add(d,"dd",String(v));}
  }
  function showIssuer(target,snapshot,after){
    $("message").textContent="Somente leitura. Indicadores desta página; confirmação local não avaliada.";
    $("title").textContent=target==="home"?"Painel geral":"Supervisão das designações";
    const stamp=add($("items"),"p","Fotografia de "+date(snapshot.asOf)+" · Indicadores desta página.");
    stamp.id="issuer-stamp";
    for(const [key,name] of Object.entries(issuerGroups)){
      const b=button($("cards"),name,()=>show("supervision"));add(b,"strong",String(snapshot.counts[key]));
    }
    if(target==="home"){button($("items"),"Consultar inventário",()=>show("supervision"));return;}
    const caption=add($("items"),"label","Filtrar esta página");caption.htmlFor="issuer-filter";
    const select=add($("items"),"select","");select.id="issuer-filter";
    select.add(new Option("Todas as propostas","all"));
    for(const [k,v] of Object.entries(issuerGroups))select.add(new Option(v,k));
    const list=add($("items"),"div","");list.id="issuer-items";
    const navigation=add($("items"),"div","");navigation.className="bar";
    const first=button(navigation,"Primeira página",()=>show("supervision"));first.disabled=after===null;
    const next=button(navigation,"Próxima página",()=>show("supervision",null,snapshot.next));next.disabled=snapshot.next===null;
    const actions=add($("items"),"div","");actions.id="issuer-actions";
    add(actions,"h3","Operações sensíveis");
    add(actions,"p","Renovação e revogação dependem de identidade institucional e confirmação expressa.");
    for(const name of ["Renovar designação","Revogar designação"]){
      const b=add(actions,"button",name);b.type="button";b.disabled=true;
    }
    const time=v=>v===null?"Não se aplica":date(v);
    function render(){
      list.replaceChildren();$("detail").replaceChildren();
      const rows=snapshot.items.filter(r=>select.value==="all"||r.category===select.value);
      for(const r of rows){
        const a=add(list,"article","");add(a,"h3",({news:"Notícia",events:"Evento",unknown:"Categoria não identificada"}[r.kind])+" · v"+r.version);
        add(a,"p",r.id);
        issuerFacts(a,[["Designação",issuerStates[r.mandateState]],["Vencimento",time(r.expiresAt)],
          ["Editorial",issuerStates[r.editorialState]],["Comprovante",issuerStates[r.receiptState]],["Renovações",r.renewals]]);
        const b=button(a,"Consultar histórico",async()=>{
          const {history}=await call({action:"history",id:r.id});
          const d=$("detail");d.replaceChildren();
          const h=add(d,"h3","Histórico de designações");h.id="issuer-history-title";h.tabIndex=-1;
          add(d,"p",r.id+(history.truncated?" · Últimos 50 registros.":""));
          for(const x of history.items)issuerFacts(d,[["Designação",x.mandate],["Estado",issuerStates[x.state]],
            ["Início",time(x.grantedAt)],["Vencimento",time(x.expiresAt)],["Revogação",time(x.revokedAt)]]);
          if(!history.items.length)add(d,"p","Nenhuma designação registrada.");
          const close=add(d,"button","Fechar histórico");close.type="button";close.onclick=()=>{d.replaceChildren();b.focus();};
          return "issuer-history-title";
        });
        b.setAttribute("aria-label","Consultar histórico da proposta "+r.id);
      }
      if(!rows.length)add(list,"p","Nenhuma proposta neste filtro.");
    }
    select.onchange=render;render();
  }
  async function show(target,note,after=null){
    clear();page=target;
    const m=await call({action:"list",...(after===null?{}:{after})});
    section=m.section;$("section").textContent=m.title;
    $("access").hidden=true;$("logout").hidden=$("central").hidden=false;
    $("profile").textContent="Perfil · "+m.profile;
    const issuer=section==="supervision"&&m.profile==="Emissor";
    $("history").hidden=issuer;
    const desk=section==="received"&&m.profile==="Revisor";
    if(desk&&!$("checking")){
      const pending=button($("history").parentNode,"Confirmações pendentes",()=>show("checking"));
      pending.id="checking";$("history").before(pending);
    }
    $("history").textContent=desk?"Histórico de decisões":"Histórico administrativo";
    for(const id of ["home","section","checking","history"]){
      const b=$(id);if(!b)continue;
      if((id==="section"?section:id)===page)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
    }
    $("message").textContent=note||"Dados desta sessão de teste. Atualize para consultar alterações de outros perfis.";
    $("title").textContent=page==="home"?"Painel geral":page==="history"?"Histórico administrativo":m.title;
    if(issuer)return showIssuer(target,m.supervision,after);
    if(desk)return showDesk(target,m);
    const migrationTitle=section==="mine"?"Migração de alunos":"Revisar migrações";
    if(page==="home"){
      for(const [text,n,dest] of [[section==="management"?"Designações vigentes ou agendadas":section==="mine"?"Rascunhos e ajustes":m.title,m.work,section],["Registros no histórico",m.history,"history"]]){
        const b=button($("cards"),text,()=>show(dest));add(b,"strong",String(n));
      }
      if(m.admission){
        const b=button($("cards"),migrationTitle,()=>show("admission"));b.id="migrations";
        add(b,"strong",String(m.migrations));
      }
      if(m.totals){
        const t=m.totals,summary=add($("items"),"section","");summary.id="projection";
        add(summary,"h3","Cadastros na base simulada");
        const totals=add(summary,"p","Alunos de iniciação científica · "+t.students+" | Pesquisadores · "+t.researchers);
        totals.id="people-counts";
        const list=add(summary,"ul","");
        domains.forEach((name,i)=>add(list,"li",name+" · "+t.domains[i]));
        add(summary,"p","Migrações reconciliadas · "+t.migrations+" | Propostas desatualizadas · "+t.outdated);
        if(t.outdated)button(summary,"Consultar propostas anteriores",()=>show("history"));
      }
      return;
    }
    if(m.admission&&page===section)button($("items"),migrationTitle,()=>show("admission"));
    if(page==="admission"){
      $("title").textContent=migrationTitle;
      if(section==="mine"){
        add($("items"),"p","Selecione um aluno sem proposta ativa ou confira as versões abaixo.");
        for(const x of m.candidates)button($("items"),(x.recheck?"Revalidar ":"Migrar ")+x.name,()=>admissionForm(x.ticket));
      }else m.items=m.items.filter(x=>x.status==="pending");
      if(!m.items.length)add($("items"),"p","Nenhuma proposta disponível.");
    }
    if(m.editor){
      const chooser=add($("items"),"div","");chooser.className="catalogs";
      for(const [path,title] of Object.entries(more))button(chooser,title,()=>edit({action:"edit",path}));
      button($("items"),"Novo rascunho de notícias",()=>edit({action:"edit",path:"data_news.json"}));
      button($("items"),"Novo rascunho de eventos",()=>edit({action:"edit",path:"data_events.json"}));
    }
    if(page==="history"&&m.trace?.length)recoveryHistory(m.trace);
    if(page!=="admission"&&!m.items.length&&!m.trace?.length)add($("items"),"p","Nenhum registro disponível.");
    for(const item of m.items){
      const a=add($("items"),"article","");
      add(a,"h3",label(item));add(a,"p",names[item.status]||"Indisponível");
      if(item.previous){
        add(a,"small","Revisão anterior · "+names[item.priorStatus]);
        if(item.status==="outdated")add(a,"p","Abra o catálogo atual para preparar uma nova proposta.");
      }
      if(item.caption)add(a,"p",item.caption);
      if(item.conflict){
        const why={MULTIPLE_PROPOSALS:"Há mais de uma proposta para o mesmo aluno.",
          STUDENT_CHANGED:"A ficha de origem foi alterada ou retirada.",
          DUPLICATE_IDENTITY:"O nome ou o Lattes coincide com outro cadastro.",
          INVALID_RESEARCHER:"Confira a função e a fotografia autorizada."};
        add(a,"p",why[item.conflict]||"Confira os dados da proposta.");
      }
      if(item.saved)add(a,"small",date(item.saved));
      if(item.role){
        add(a,"p",period(item));add(a,"small","Designação por "+item.issuer+" em "+date(item.issued));
        if(item.revoked!==null)add(a,"small","Revogação por "+item.revoker+" em "+date(item.revoked));
      }
      if(item.files!==undefined&&item.status!=="missing")add(a,"p","Catálogos simulados · "+item.files+" de 2");
      if(item.steps)add(a,"p","Etapas registradas · "+item.steps);
      if(item.reason)add(a,"p",item.reason==="PAIR_CONFIRMED"?"Dois resultados conferidos":reasons[item.reason]);
      if(page==="history")continue;
      if(item.historical){
        if(item.recoverable&&item.ticket)button(a,"Comparar e recuperar",()=>compareDraft(item.ticket));
        if(item.previous&&item.ticket)button(a,"Consultar versão anterior",()=>inspect({action:"inspect",ticket:item.ticket}));
        continue;
      }
      if(item.editable)button(a,"Editar versão",()=>page==="admission"?admissionForm(item.ticket):edit({action:"edit",ticket:item.ticket}));
      if(item.role){
        if(["active","scheduled"].includes(item.status))button(a,"Conferir revogação",()=>inspect({action:"revoke",ticket:item.ticket}));
      }else button(a,"Conferir",()=>inspect({action:"inspect",ticket:item.ticket}));
    }
    if(page==="management"){
      $("role").onchange();$("assign").hidden=false;$("person").add(new Option("Selecione",""));
      for(const p of m.people)$("person").add(new Option(p.label,p.ticket));
    }
  }
  async function inspect(cmd){
    const m=await call(cmd);
    if(m.conflict)return show(page,"Conflito de vigência. Confira a função e o período na categoria.");
    clear();const d=$("detail");$("title").textContent=label(m);
    if(m.previous){
      $("title").textContent=label(m)+" · Somente leitura";
      $("message").textContent="Esta versão é anterior à migração. Para propor alterações, abra o cadastro atualizado.";
    }
    if(m.role)add(d,"p",period(m));
    if(m.caption)add(d,"p",m.caption);
    if(m.admittedResearcher)migrationView(m);
    if(page==="reconciliation"&&m.files!==undefined){
      add(d,"p",names[m.outcome]);
      add(d,"p","Resultados verificados para iniciação científica e pesquisadores · "+m.files+" de 2.");
      add(d,"p","O registro da conferência não permite repetir a operação.");
    }
    if(m.rows)rowsView(m.rows,false,m.path);
    if(m.content){
      for(const lang of ["pt","en","es"]){
        add(d,"h3",lang.toUpperCase()+" · "+m.content.title[lang]);add(d,"p",m.content.desc[lang]);
      }
      add(d,"p","Imagem · "+m.content.image);
    }
    if(m.diff){
      add(d,"p",m.author+" · "+m.reviewer+" · Base "+m.base);
      for(const row of m.diff){
        add(d,"h3",row.field);const pair=add(d,"div","");pair.className="pair";
        for(const [name,value] of [["Atual",row.before],["Proposto",row.after]]){
          const box=add(pair,"div","");add(box,"b",name);box.append(document.createTextNode(value));
        }
      }
    }
    if(m.stages?.length){
      const ol=add(d,"ol","");for(const stage of m.stages)add(ol,"li",stages[stage]||"Falha de execução");
      add(d,"p","Último efeito · "+(stages[m.lastEffect]||"Nenhum"));
    }
    if(m.challenge){
      const text=add(d,"label",""),box=add(text,"input","");box.type="checkbox";box.id="agree";
      text.append(" Conferi os dados desta operação.");
      const choices=[];
      function option(title,body){
        const b=button(d,title,async()=>{
          if(!box.checked||!window.confirm(title+"?")){box.checked=false;box.onchange();return "agree";}
          const result=await call({...body,challenge:m.challenge});
          return show(page,(names[result.status]||"Operação registrada")+". Nenhum conteúdo foi publicado.");
        });b.disabled=true;choices.push(b);
      }
      const base={ticket:m.ticket,confirm:true};
      if(page==="mine"||(page==="admission"&&section==="mine"))option("Enviar para revisão",{...base,action:"submit"});
      if(page==="review"||(page==="admission"&&section==="review")){
        option("Aprovar conteúdo conferido",{...base,action:"decide",reason:"verified_content"});
        option("Devolver para ajustes",{...base,action:"decide",reason:"changes_required"});
      }
      if(page==="execution")option("Simular alterações",{...base,action:"simulate"});
      if(page==="reconciliation"){
        const reason=m.status==="completed"&&m.files===2?"PAIR_CONFIRMED":m.status==="failed"?"FAILURE_CONFIRMED":"INTERRUPTION_CONFIRMED";
        option(reasons[reason],{...base,action:"record",reason});
      }
      if(page==="management")option(m.kind==="appoint"?"Confirmar designação":"Confirmar revogação",{action:"confirm",agree:true});
      box.onchange=()=>choices.forEach(b=>b.disabled=!box.checked);
    }
    button(d,"Voltar",()=>show(page));
  }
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
    const when=id=>$(id).value?Date.parse($(id).value+"Z"):null;
    run(()=>inspect({action:"appoint",person:$("person").value,role:$("role").value,path:$("path").value,starts:when("starts"),ends:when("ends")}));
  };
  $("access").onsubmit=e=>{e.preventDefault();run(()=>{token=$("key").value;$("key").value="";return show("home");});};
  $("home").onclick=()=>run(()=>show("home"));
  $("history").onclick=()=>run(()=>show("history"));
  $("section").onclick=()=>run(()=>show(section));
  $("refresh").onclick=()=>run(()=>show(page));
  $("logout").onclick=()=>run(async()=>{
    let closed=false;
    try{closed=(await call({action:"logout"})).closed===true;}
    finally{
      reset();
      if(!closed)$("message").textContent="Dados locais limpos. O servidor não confirmou o encerramento. Encerre o processo de teste.";
      $("key").focus();
    }
  });
  window.addEventListener("pagehide",reset);
})();
