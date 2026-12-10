"use strict";
(()=>{
 const $=id=>document.getElementById(id),api=globalThis.LCMStructure,f=globalThis.LCMStructureFixtures,c=api.createStructure(f);
 const labels={id:"Identificador",title:"Título",description:"Descrição",image:"Referência de imagem"},langs={pt:"Português",en:"English",es:"Español"};
 let id=c.list()[0]?.id??null,dirty=false;
 function note(msg,error=false){$("status").textContent=msg;$("status").className=error?"error":"ok";}
 function list(){
  const inv=c.inventory(),counts=new Map(inv.domains.map(d=>[d.id,d.researchers])),found=c.search($("query").value);
  $("count").textContent=found.length+" de "+c.list().length+" domínio(s)";$("records").replaceChildren();
  for(const d of found){const li=document.createElement("li"),b=document.createElement("button");b.type="button";b.textContent=d.id+" · "+d.title.pt+" ("+counts.get(d.id)+" pesquisador(es))";b.setAttribute("aria-current",String(d.id===id));b.addEventListener("click",()=>{if(discard())open(d.id);});li.append(b);$("records").append(li);}
  $("subareas").replaceChildren();for(const g of inv.subareaGroups){const li=document.createElement("li");li.textContent="ID "+g.id+": "+g.publications+" publicação(ões)";$("subareas").append(li);}
  $("integrity").textContent=inv.orphanResearchers.length+" vínculo(s) órfão(s) · "+inv.researcherTotal+" pesquisadores · "+inv.publicationTotal+" publicações (agrupadas separadamente)";
 }
 function read(){return {title:Object.fromEntries(api.LANGS.map(l=>[l,$("title-"+l).value])),description:Object.fromEntries(api.LANGS.map(l=>[l,$("description-"+l).value])),image:$("image").value};}
 function preview(){const d=read(),l=$("lang").value;$("preview-title").textContent=d.title[l];$("preview-description").textContent=d.description[l];$("preview-image").textContent="Imagem (referência): "+d.image;}
 function summary(){
  const diff=c.changes();$("summary").textContent=diff.length+" domínio(s) alterado(s)"+(dirty?" · formulário não aplicado":"");$("changes").replaceChildren();
  for(const d of diff){const li=document.createElement("li");li.textContent=(d.operation==="append"?"Inclusão":"Edição")+" #"+d.id+": "+d.fields.map(k=>labels[k]).join(", ");$("changes").append(li);}
  $("export").disabled=dirty||!diff.length;
 }
 function field(parent,key,label,value,kind="input"){
  const wrap=document.createElement("label");wrap.textContent=label;const e=document.createElement(kind);e.id=key;e.required=true;e.maxLength=12000;
  if(kind==="select"){for(const a of [...new Set([...(value?[value]:[]),...f.assets])])e.add(new Option(a,a));e.value=value||f.assets[0];}else e.value=value||"";
  wrap.append(e);parent.append(wrap);
 }
 function open(next){
  id=next;dirty=false;const d=c.list().find(x=>x.id===id)||{},area=$("fields");area.replaceChildren();
  $("form-heading").textContent=id===null?"Novo domínio":"Editar domínio #"+id;
  $("identity").textContent=id===null?"ID atribuído ao aplicar o rascunho.":"ID "+id+" (imutável)";
  for(const l of api.LANGS){const fs=document.createElement("fieldset"),lg=document.createElement("legend");lg.textContent=langs[l];fs.append(lg);field(fs,"title-"+l,"Título",d.title?.[l]);field(fs,"description-"+l,"Descrição",d.description?.[l],"textarea");area.append(fs);}
  field(area,"image","Referência de imagem",d.image,"select");list();preview();summary();note("");
 }
 function discard(){return !dirty||window.confirm("Descartar alterações ainda não aplicadas?");}
 $("query").addEventListener("input",list);$("new").addEventListener("click",()=>{if(discard())open(null);});
 $("lang").addEventListener("change",preview);$("editor").addEventListener("input",()=>{dirty=true;preview();summary();});
 $("editor").addEventListener("submit",e=>{e.preventDefault();try{const d=read();if(id===null)id=c.append(d);else c.update(id,d);open(id);note("Rascunho atualizado. Nada foi publicado.");}catch{note("Dados inválidos. Confira os três idiomas e a imagem autorizada.",true);}});
 $("reset").addEventListener("click",()=>{if(window.confirm("Descartar todas as alterações dos domínios?")){c.reset();open(c.list()[0]?.id??null);note("Rascunho descartado.");}});
 $("export").addEventListener("click",()=>{if(dirty)return;try{const blob=new Blob([JSON.stringify(c.exportReview(),null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lcm-estrutura-sintetica.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);note("Relatório exportado. Nenhuma escrita remota.");}catch{note("Não há alterações válidas.",true);}});
 open(id);
})();