"use strict";
(()=>{
 const $=id=>document.getElementById(id),api=globalThis.LCMInstitutional,c=api.createIntro(globalThis.LCMInstitutionalFixtures);
 const names={pt:"Português",en:"English",es:"Español"};
 let dirty=false;
 function note(msg,error=false){$("status").textContent=msg;$("status").className=error?"error":"ok";}
 function read(){return Object.fromEntries(api.LANGS.map(l=>[l,$("text-"+l).value]));}
 function preview(){const l=$("lang").value;$("preview-text").textContent=$("text-"+l).value;$("preview-text").lang=l;}
 function summary(){
  const changes=c.changes();$("summary").textContent=changes.length+" idioma(s) alterado(s)"+(dirty?" · formulário não aplicado":"");$("changes").replaceChildren();
  for(const x of changes){const li=document.createElement("li");li.textContent=names[x.language]+": "+x.beforeLength+" → "+x.afterLength+" caracteres no JSON";$("changes").append(li);}
  $("export").disabled=dirty||!changes.length;
 }
 function render(){
  const data=c.read();$("fields").replaceChildren();
  for(const l of api.LANGS){const label=document.createElement("label");label.textContent=names[l];const t=document.createElement("textarea");t.id="text-"+l;t.lang=l;t.required=true;t.maxLength=12000;t.value=data[l];label.append(t);$("fields").append(label);}
  dirty=false;preview();summary();
 }
 $("lang").addEventListener("change",preview);
 $("editor").addEventListener("input",()=>{dirty=true;preview();summary();});
 $("editor").addEventListener("submit",e=>{e.preventDefault();try{c.apply(read());render();note("Rascunho atualizado. Nada foi publicado.");}catch{note("Conteúdo inválido. Use texto simples nos três idiomas e respeite o limite de 12.000 caracteres por versão no JSON, incluindo quebras de linha.",true);}});
 $("reset").addEventListener("click",()=>{if(window.confirm("Descartar todas as alterações da apresentação?")){c.reset();render();note("Rascunho descartado.");}});
 $("export").addEventListener("click",()=>{if(dirty)return;try{const blob=new Blob([JSON.stringify(c.exportReview(),null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lcm-apresentacao-sintetica.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);note("Relatório exportado. Nenhuma escrita remota.");}catch{note("Não há alterações válidas.",true);}});
 render();
})();