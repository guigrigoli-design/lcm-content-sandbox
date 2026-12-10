"use strict";
(()=>{
 const $=id=>document.getElementById(id),api=globalThis.LCMMembers,f=globalThis.LCMMembersFixtures;
 const labels={domain_id:"Domínio",name:"Nome",role:"Função",bio:"Biografia",lattes:"Referência Lattes",photo:"Fotografia (referência)",order:"Ordem"};
 const langs={pt:"Português",en:"English",es:"Español"};
 const catalogs=Object.fromEntries(Object.keys(api.FIELDS).map(bucket=>[bucket,api.createMembers({bucket,rows:f[bucket],domains:f.domains,assets:f.assets})]));
 let bucket="researchers",index=0,dirty=false;
 const cat=()=>catalogs[bucket],fields=()=>api.FIELDS[bucket];
 const note=(msg,error=false)=>{$("status").textContent=msg;$("status").className=error?"error":"ok";};
 function opts(el,values,empty=false){el.replaceChildren();if(empty)el.add(new Option("Todos",""));for(const v of values)el.add(new Option(typeof v==="number"?api.DOMAIN_TITLES[v].pt:String(v),String(v)));}
 function renderList(){
  const found=cat().search($("query").value,bucket==="researchers"?$("domain-filter").value:"");
  $("count").textContent=found.length+" de "+cat().list().length+" registro(s)";$("records").replaceChildren();
  for(const {index:i,row} of found){
   const li=document.createElement("li"),btn=document.createElement("button");btn.type="button";btn.textContent=row.name;btn.setAttribute("aria-current",String(i===index));btn.addEventListener("click",()=>{if(discard())open(i);});li.append(btn);$("records").append(li);
  }
 }
 function summary(){
  const diff=cat().changes();$("summary").textContent=diff.length+" registro(s) alterado(s)"+(dirty?" · formulário não aplicado":"");$("changes").replaceChildren();
  for(const c of diff){const li=document.createElement("li");li.textContent=(c.operation==="append"?"Inclusão":"Edição")+" #"+(c.index+1)+": "+c.fields.map(k=>labels[k]).join(", ");$("changes").append(li);}
  $("export").disabled=dirty||!diff.length;
 }
 function field(parent,id,label,value,kind="input",values=[]){
  const wrapper=document.createElement("label");wrapper.textContent=label;
  const el=document.createElement(kind);el.id=id;el.required=true;
  if(kind==="select")opts(el,values);
  else el.maxLength=id==="field-name"?300:12000;
  el.value=value??(kind==="select"?String(values[0]):"");wrapper.append(el);parent.append(wrapper);
 }
 function read(){
  const row={};
  for(const k of fields()){
   if(k==="role"||k==="bio")row[k]=Object.fromEntries(api.LANGS.map(l=>[l,$("field-"+k+"-"+l).value]));
   else row[k]=k==="domain_id"?Number($("field-"+k).value):$("field-"+k).value;
  }
  return row;
 }
 function preview(){
  const row=read(),lang=$("preview-lang").value;
  $("preview-name").textContent=row.name||"Sem nome";$("preview-role").textContent=row.role?.[lang]||"";$("preview-bio").textContent=row.bio?.[lang]||"";
  $("preview-domain").textContent=bucket==="researchers"?(api.DOMAIN_TITLES[row.domain_id]?.[lang]||""):"";
 }
 function open(i){
  index=i;dirty=false;const row=cat().list()[i]||{};const area=$("fields");area.replaceChildren();
  $("form-heading").textContent=i<0?"Novo registro":"Editar registro #"+(i+1);
  $("order").textContent=bucket==="coordinators"?"Ordem: "+(row.order??"Atribuída ao aplicar (não editável)"):"";
  for(const k of fields().filter(k=>k!=="role"&&k!=="bio")){
   if(k==="domain_id")field(area,"field-"+k,labels[k],row[k],"select",f.domains);
   else if(k==="photo")field(area,"field-"+k,labels[k],row[k],"select",[...new Set([...(row.photo?[row.photo]:[]),...f.assets])]);
   else field(area,"field-"+k,labels[k],row[k]);
  }
  for(const l of api.LANGS){
   const trans=fields().filter(k=>k==="role"||k==="bio");
   if(trans.length){const fs=document.createElement("fieldset"),legend=document.createElement("legend");legend.textContent=langs[l];fs.append(legend);for(const k of trans)field(fs,"field-"+k+"-"+l,labels[k],row[k]?.[l],k==="bio"?"textarea":"input");area.append(fs);}
  }
  renderList();preview();summary();note("");
 }
 function discard(){return !dirty||window.confirm("Descartar alterações ainda não aplicadas?");}
 $("bucket").addEventListener("change",()=>{if(!discard()){$("bucket").value=bucket;return;}bucket=$("bucket").value;$("query").value="";$("domain-filter").value="";$("domain-filter-label").hidden=bucket!=="researchers";open(cat().list().length?0:-1);});
 for(const id of ["query","domain-filter"])$(id).addEventListener("input",renderList);
 $("new").addEventListener("click",()=>{if(discard())open(-1);});
 $("editor").addEventListener("input",()=>{dirty=true;preview();summary();});
 $("preview-lang").addEventListener("change",preview);
 $("editor").addEventListener("submit",e=>{e.preventDefault();try{const row=read();if(index<0){cat().append(row);index=cat().list().length-1;}else cat().update(index,row);open(index);note("Rascunho atualizado. Nada foi publicado.");}catch{note("Registro inválido. Confira idiomas, domínio, referência Lattes HTTPS e fotografia autorizada.",true);}});
 $("reset").addEventListener("click",()=>{if(window.confirm("Descartar todas as alterações desta seção?")){cat().reset();open(cat().list().length?0:-1);note("Rascunho descartado.");}});
 $("export").addEventListener("click",()=>{if(dirty)return;try{const report=cat().exportReview(),blob=new Blob([JSON.stringify(report,null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lcm-integrantes-sinteticos-"+bucket+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);note("Relatório exportado. Nenhuma escrita remota.");}catch{note("Não há alterações válidas.",true);}});
 opts($("domain-filter"),f.domains,true);open(0);
})();