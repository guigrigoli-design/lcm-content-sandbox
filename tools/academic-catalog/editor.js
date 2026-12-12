"use strict";
(()=>{
 const $=id=>document.getElementById(id),api=globalThis.LCMAcademicCatalog,fixtures=globalThis.LCMAcademicFixtures;
 const labels={domain_id:"Domínio de pesquisa",title:"Título",authors:"Autores",journal:"Periódico",year:"Ano",link:"Link HTTPS",type:"Tipo",researcher:"Pesquisador",file_link:"Link do trabalho"};
 const catalogs=Object.fromEntries(Object.entries(fixtures).map(([bucket,rows])=>[bucket,api.createCatalog({bucket,rows})]));
 let bucket="publications",index=0,dirty=false;
 const cat=()=>catalogs[bucket], groups=()=>bucket==="publications"?api.GROUPS:api.TYPES;
 const note=(msg,error=false)=>{$("status").textContent=msg;$("status").className=error?"error":"ok";};
 function options(el,values,empty=false){el.replaceChildren();if(empty)el.add(new Option("Todas",""));for(const v of values)el.add(new Option(bucket==="publications"?api.DOMAIN_TITLES[v].pt:String(v),String(v)));}
 function renderList(){
  const found=cat().search($("query").value,$("year-filter").value,$("group-filter").value);
  $("count").textContent=found.length+" de "+cat().list().length+" registro(s)";
  $("records").replaceChildren();
  for(const {index:i,row} of found){
   const li=document.createElement("li"),btn=document.createElement("button");
   btn.type="button";btn.textContent=row.year+" · "+row.title;btn.setAttribute("aria-current",String(i===index));
   btn.addEventListener("click",()=>{if(discard())open(i);});li.append(btn);$("records").append(li);
  }
 }
 function summary(){
  const changes=cat().changes();$("summary").textContent=changes.length+" registro(s) alterado(s)"+(dirty?" · formulário não aplicado":"");
  $("changes").replaceChildren();
  for(const c of changes){const li=document.createElement("li");li.textContent=(c.operation==="append"?"Inclusão":"Edição")+" #"+(c.index+1)+": "+c.fields.map(k=>labels[k]).join(", ");$("changes").append(li);}
  $("export").disabled=dirty||!changes.length;
 }
 function open(i){
  index=i;dirty=false;const row=cat().list()[i]||{};
  $("form-heading").textContent=i<0?"Novo registro":"Editar registro #"+(i+1);
  $("fields").replaceChildren();
  for(const k of api.FIELDS[bucket]){
   const label=document.createElement("label");label.textContent=labels[k];
   const el=document.createElement(k==="type"||k==="domain_id"?"select":"input");el.id="field-"+k;el.required=true;
   if(el.tagName==="SELECT")options(el,groups());
   else {el.maxLength=k==="year"?4:12000;if(k==="year")el.inputMode="numeric";}
   el.value=row[k]??(el.tagName==="SELECT"?String(groups()[0]):"");label.append(el);$("fields").append(label);
  }
  $("downloads").textContent="Downloads (metadado histórico, não editável): "+(row.downloads??0);
  renderList();summary();note("");
 }
 function discard(){return !dirty||window.confirm("Descartar alterações ainda não aplicadas?");}
 $("bucket").addEventListener("change",()=>{if(!discard()){$("bucket").value=bucket;return;}bucket=$("bucket").value;$("query").value="";$("year-filter").value="";options($("group-filter"),groups(),true);open(cat().list().length?0:-1);});
 for(const id of ["query","year-filter","group-filter"])$(id).addEventListener("input",renderList);
 $("new").addEventListener("click",()=>{if(discard())open(-1);});
 $("editor").addEventListener("input",()=>{dirty=true;summary();});
 $("editor").addEventListener("submit",e=>{
  e.preventDefault();try{
   const row=Object.fromEntries(api.FIELDS[bucket].map(k=>[k,$("field-"+k).value]));
   if(bucket==="publications")row.domain_id=Number(row.domain_id);else{if(!/^\d{4}$/.test(row.year))throw Error("INVALID_YEAR");row.year=Number(row.year);}
   if(index<0){cat().append(row);index=cat().list().length-1;}else cat().update(index,row);
   open(index);note("Rascunho atualizado. Nada foi publicado.");
  }catch{note("Registro inválido. Confira campos obrigatórios, ano, categoria e link HTTPS.",true);}
 });
 $("reset").addEventListener("click",()=>{if(window.confirm("Descartar todas as alterações desta seção?")){cat().reset();open(cat().list().length?0:-1);note("Rascunho descartado.");}});
 $("export").addEventListener("click",()=>{if(dirty)return;try{
  const report=cat().exportReview(),blob=new Blob([JSON.stringify(report,null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="lcm-relatorio-sintetico-"+bucket+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);note("Relatório exportado. Nenhuma escrita remota.");
 }catch{note("Não há alterações válidas.",true);}});
 options($("group-filter"),groups(),true);open(0);
})();