"use strict";
(()=>{
  const $=id=>document.getElementById(id);
  const names={rejected:"Rejeitada",draft:"Rascunho",pending:"Em revisão",approved:"Aprovada",returned:"Devolvida para ajustes",
    missing:"Disponível para simulação",completed:"Simulação concluída",interrupted:"Execução interrompida",
    failed:"Falha registrada",reviewed:"Reconciliação registrada",active:"Vigente",scheduled:"Agendada",
    revoked:"Revogada",expired:"Encerrada"};
  const roles={approve:"Revisor",simulate:"Executor",reconcile:"Reconciliador"};
  const more={"data_intro.json":"Apresentação institucional","data_domains.json":"Domínios de pesquisa",
    "data_researchers.json":"Pesquisadores","data_coordinators.json":"Coordenadores","data_emeriti.json":"Pesquisadores eméritos",
    "data_publications.json":"Publicações científicas","data_theses.json":"Teses e dissertações","data_ic.json":"Iniciação científica"};
  const categories={"data_news.json":"Notícias","data_events.json":"Eventos",...more};
  const reasons={FAILURE_CONFIRMED:"Falha confirmada",INTERRUPTION_CONFIRMED:"Interrupção confirmada"};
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
  function clear(){
    for(const id of ["items","detail","cards","person"])$(id).replaceChildren();
    $("assign").hidden=true;$("assign").reset();$("title").textContent="";
  }
  function reset(){
    generation++;clearTimeout(timer);clear();page="home";token=section=$("key").value="";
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
        clear();$("message").textContent="Não foi possível confirmar. Verifique o acesso e atualize o painel para consultar o resultado.";
        focus="message";
      }
    }finally{
      busy=false;$("access").inert=$("central").inert=$("logout").disabled=false;
      if(id===generation)$(focus).focus();
    }
  }
  const fields={title:"Título",desc:"Descrição",image:"Imagem",id:"Código",active:"Ativo",day:"Dia",month:"Mês",type:"Tipo",time:"Horário",material_link:"Material",
    intro:"Apresentação",description:"Descrição",domain_id:"Domínio",name:"Nome",role:"Função",lattes:"Currículo Lattes",photo:"Fotografia",bio:"Biografia",order:"Ordem",
    authors:"Autores",journal:"Periódico",year:"Ano",link:"Link",downloads:"Downloads",researcher:"Pesquisador",file_link:"Arquivo",date:"Data",join_date:"Data de ingresso"};
  const domains=["Ciência, Tecnologia e Inovação","Preparo e Emprego","Ambiente Estratégico"];
  const sections={coords:"Orientadores",docs:"Documentos",students:"Alunos"};
  function rowsView(rows,editing,path,section){
    const d=$("detail");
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
  async function show(target,note){
    clear();page=target;
    const m=await call({action:"list"});
    section=m.section;$("section").textContent=m.title;
    $("access").hidden=true;$("logout").hidden=$("central").hidden=false;
    $("profile").textContent="Perfil · "+m.profile;
    for(const id of ["home","section","history"]){
      const b=$(id);if((id==="section"?section:id)===page)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
    }
    $("message").textContent=note||"Dados desta sessão de teste. Atualize para consultar alterações de outros perfis.";
    $("title").textContent=page==="home"?"Painel geral":page==="history"?"Histórico administrativo":m.title;
    if(page==="home"){
      for(const [text,n,dest] of [[section==="management"?"Designações vigentes ou agendadas":section==="mine"?"Rascunhos e ajustes":m.title,m.work,section],["Registros no histórico",m.history,"history"]]){
        const b=button($("cards"),text,()=>show(dest));add(b,"strong",String(n));
      }
      return;
    }
    if(m.editor){
      const chooser=add($("items"),"div","");chooser.className="catalogs";
      for(const [path,title] of Object.entries(more))button(chooser,title,()=>edit({action:"edit",path}));
      button($("items"),"Novo rascunho de notícias",()=>edit({action:"edit",path:"data_news.json"}));
      button($("items"),"Novo rascunho de eventos",()=>edit({action:"edit",path:"data_events.json"}));
    }
    if(!m.items.length)add($("items"),"p","Nenhum registro disponível.");
    for(const item of m.items){
      const a=add($("items"),"article","");
      add(a,"h3",label(item));add(a,"p",names[item.status]||"Indisponível");
      if(item.caption)add(a,"p",item.caption);
      if(item.saved)add(a,"small",date(item.saved));
      if(item.role){
        add(a,"p",period(item));add(a,"small","Designação por "+item.issuer+" em "+date(item.issued));
        if(item.revoked!==null)add(a,"small","Revogação por "+item.revoker+" em "+date(item.revoked));
      }
      if(item.steps)add(a,"p","Etapas registradas · "+item.steps);
      if(item.reason)add(a,"p",reasons[item.reason]);
      if(page==="history")continue;
      if(item.editable)button(a,"Editar versão",()=>edit({action:"edit",ticket:item.ticket}));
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
    if(m.role)add(d,"p",period(m));
    if(m.caption)add(d,"p",m.caption);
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
      if(page==="mine")option("Enviar para revisão",{...base,action:"submit"});
      if(page==="review"){
        option("Aprovar conteúdo conferido",{...base,action:"decide",reason:"verified_content"});
        option("Devolver para ajustes",{...base,action:"decide",reason:"changes_required"});
      }
      if(page==="execution")option("Simular alterações",{...base,action:"simulate"});
      if(page==="reconciliation"){
        const reason=m.status==="failed"?"FAILURE_CONFIRMED":"INTERRUPTION_CONFIRMED";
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
