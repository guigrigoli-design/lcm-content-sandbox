"use strict";
(()=>{
 const $=id=>document.getElementById(id),api=globalThis.LCMIC,f=globalThis.LCMICFixtures,c=api.createIC(f);
 const labels={name:"Nome",title:"Título",role:"Função",bio:"Biografia",lattes:"Referência Lattes",photo:"Referência de fotografia",domain_id:"Domínio de pesquisa",year:"Ano",date:"Data do documento",join_date:"Data de ingresso",link:"Link do documento"};
 const sections={coords:"Orientadores",docs:"Documentação",students:"Pesquisadores (alunos)"},langs={pt:"Português",en:"English",es:"Español"};
 let bucket="coords",index=0,dirty=false;
 function note(msg,error=false){$("status").textContent=msg;$("status").className=error?"error":"ok";}
 function options(el,values,blank){el.replaceChildren();if(blank)el.add(new Option(blank,""));for(const v of values)el.add(new Option(typeof v==="number"?api.DOMAIN_TITLES[v].pt:v,String(v)));}
 function list(){
  const rows=c.search(bucket,$("query").value,$("year-filter").value,$("domain-filter").value);$("count").textContent=rows.length+" de "+c.list(bucket).length+" registro(s)";$("records").replaceChildren();
  for(const {index:i,row} of rows){const li=document.createElement("li"),b=document.createElement("button");b.type="button";b.textContent=row.title||row.name;b.setAttribute("aria-current",String(i===index));b.addEventListener("click",()=>{if(discard())open(i);});li.append(b);$("records").append(li);}
 }
 function field(parent,key,label,value,kind="input",values=[]){
  const w=document.createElement("label");w.textContent=label;const e=document.createElement(kind);e.id=key;e.required=true;
  if(kind==="select")options(e,values,key==="field-domain_id"?"Selecione um domínio":null);
  else{e.maxLength=key==="field-year"?4:key==="field-name"?300:12000;if(key==="field-year")e.inputMode="numeric";if(key==="field-date"||key==="field-join_date")e.placeholder="AAAA-MM-DD";}
  e.value=value??(kind==="select"&&key!=="field-domain_id"?String(values[0]||""):"");w.append(e);parent.append(w);
 }
 function read(){
  const r={};for(const k of api.FIELDS[bucket]){
   if(k==="role"||k==="bio")r[k]=Object.fromEntries(api.LANGS.map(l=>[l,$("field-"+k+"-"+l).value]));
   else{const v=$("field-"+k).value;r[k]=k==="year"?(/^\d{4}$/.test(v)?Number(v):v):k==="domain_id"?(v?Number(v):null):v;}
  }return r;
 }
 function preview(){
  const r=read(),l=$("lang").value;
  $("preview-title").textContent=r.title||r.name||"Sem título";
  $("preview-meta").textContent=[r.year,r.date||r.join_date,api.DOMAIN_TITLES[r.domain_id]?.[l]].filter(Boolean).join(" · ");
  $("preview-role").textContent=r.role?.[l]||"";$("preview-bio").textContent=r.bio?.[l]||"";
 }
 function summary(){
  const diff=c.changes();$("summary").textContent=diff.length+" registro(s) alterado(s)"+(dirty?" · formulário não aplicado":"");$("changes").replaceChildren();
  for(const x of diff){const li=document.createElement("li");li.textContent=sections[x.section]+" #"+(x.index+1)+" · "+(x.operation==="append"?"Inclusão":"Edição")+": "+x.fields.map(k=>labels[k]).join(", ");$("changes").append(li);}
  $("export").disabled=dirty||!diff.length;
 }
 function open(i){
  index=i;dirty=false;const r=c.list(bucket)[i]||{},area=$("fields");area.replaceChildren();$("form-heading").textContent=i<0?"Novo registro":"Editar registro #"+(i+1);
  for(const k of api.FIELDS[bucket].filter(k=>k!=="role"&&k!=="bio")){
   if(k==="domain_id")field(area,"field-"+k,labels[k],r[k],"select",api.DOMAIN_IDS);
   else if(k==="photo")field(area,"field-"+k,labels[k],r[k],"select",[...new Set([...(r.photo?[r.photo]:[]),...f.assets])]);
   else field(area,"field-"+k,labels[k],r[k]);
  }
  for(const l of api.LANGS){const trans=api.FIELDS[bucket].filter(k=>k==="role"||k==="bio");if(trans.length){const fs=document.createElement("fieldset"),lg=document.createElement("legend");lg.textContent=langs[l];fs.append(lg);for(const k of trans)field(fs,"field-"+k+"-"+l,labels[k],r[k]?.[l],k==="bio"?"textarea":"input");area.append(fs);}}
  $("year-label").hidden=bucket==="coords";$("domain-label").hidden=bucket!=="students";list();preview();summary();note("");
 }
 function discard(){return !dirty||window.confirm("Descartar alterações ainda não aplicadas?");}
 $("bucket").addEventListener("change",()=>{if(!discard()){$("bucket").value=bucket;return;}bucket=$("bucket").value;$("query").value="";$("year-filter").value="";$("domain-filter").value="";open(c.list(bucket).length?0:-1);});
 for(const k of ["query","year-filter","domain-filter"])$(k).addEventListener("input",list);
 $("new").addEventListener("click",()=>{if(discard())open(-1);});
 $("lang").addEventListener("change",preview);$("editor").addEventListener("input",()=>{dirty=true;preview();summary();});
 $("editor").addEventListener("submit",e=>{e.preventDefault();try{const r=read();if(index<0){c.append(bucket,r);index=c.list(bucket).length-1;}else c.update(bucket,index,r);open(index);note("Rascunho atualizado. Nada foi publicado.");}catch{note("Registro inválido. Confira campos obrigatórios, domínio, datas, referências e traduções.",true);}});
 $("reset").addEventListener("click",()=>{if(window.confirm("Descartar alterações desta seção?")){c.reset(bucket);open(c.list(bucket).length?0:-1);note("Rascunho descartado.");}});
 $("export").addEventListener("click",()=>{if(dirty)return;try{const blob=new Blob([JSON.stringify(c.exportReview(),null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lcm-ic-sintetico.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);note("Relatório exportado. Nenhuma escrita remota.");}catch{note("Não há alterações válidas.",true);}});
 options($("domain-filter"),api.DOMAIN_IDS,"Todos");open(0);
})();