"use strict";
const assert=require("node:assert/strict");
function once(s,a,b){assert.equal(s.split(a).length,2,"DRAFT_UI_ANCHOR_CHANGED");return s.replace(a,b);}
function page(s){
 s=once(s,'<p class="notice">Os rascunhos são mantidos somente na memória da página e desaparecem ao fechá-la.</p>','<p class="notice">Aplique as alterações e salve explicitamente para recuperar o rascunho depois. Nenhum conteúdo é publicado.</p>');
 s=once(s,'<p id="revision" role="status"></p>','<p id="revision" role="status"></p><section aria-label="Meus rascunhos"><h3>Meus rascunhos</h3><p>Um conjunto de dados por rascunho. A recuperação exige revisão compatível.</p><button id="draft-save" type="button" disabled>Salvar novo rascunho</button><button id="draft-list" type="button">Consultar meus rascunhos</button><label>Rascunho salvo<select id="draft-choice"><option value="">Selecione</option></select></label><button id="draft-load" type="button" disabled>Retomar edição</button><p id="draft-status" role="status"></p></section>');
 return s;
}
function transport(s){
 return once(s,'snapshot:["snapshot",[]],','draftSave:["drafts/save",["raw"]],draftList:["drafts/list",[]],draftLoad:["drafts/load",["id"]],snapshot:["snapshot",[]],');
}
function client(s){
 s=once(s,'let center=null,sha=null,epoch=0,busy=false;','let center=null,sha=null,original=null,epoch=0,busy=false;');
 s=once(s,'center=null;sha=null;httpClient.invalidate();','center=null;sha=null;original=null;httpClient.invalidate();');
 s=once(s,'center=model.createCenter({data:s.data,assets:s.assets});sha=s.sha;','center=model.createCenter({data:s.data,assets:s.assets});original=center.snapshot();sha=s.sha;');
 s=once(s,'  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,current:',`  function flags(r){if(!r||r.syntheticOnly!==true||r.writeEnabled!==false||r.deployEnabled!==false)fail("INVALID_DRAFT_RESPONSE");}
  function meta(r){if(!UUID.test(r.id||"")||!Number.isInteger(r.version)||r.version<1||r.version>100||!SHA.test(r.baseSha||"")||!Object.values(paths).includes(r.path)||!DIGEST.test(r.contentDigest||""))fail("INVALID_DRAFT_RESPONSE");}
  async function saveDraft(id,expectedVersion){return guarded(async check=>{
   if(!center)fail("LOAD_REQUIRED");const keys=[...new Set(center.changes().map(d=>d.section.startsWith("ic.")?"ic":d.section))];if(keys.length!==1)fail("ONE_FILE_REQUIRED");
   const k=keys[0],before=center.snapshot(),content=JSON.stringify(before[k]);
   const r=await httpClient.invoke("draftSave",{raw:JSON.stringify({id,expectedVersion,baseSha:sha,path:paths[k],content})});check();flags(r);
   if(!same(before,center.snapshot()))fail("DRAFT_CHANGED");if(["conflict","limit"].includes(r.status))return r;
   meta(r);if(r.status!=="saved"||r.id!==id||r.version!==expectedVersion+1||r.baseSha!==sha||r.path!==paths[k])fail("INVALID_DRAFT_RESPONSE");
   return r;
  });}
  async function listDrafts(){return guarded(async check=>{const r=await httpClient.invoke("draftList",{});check();flags(r);if(r.status!=="listed"||!Array.isArray(r.drafts)||r.drafts.length>50)fail("INVALID_DRAFT_RESPONSE");for(const d of r.drafts)meta(d);return r.drafts;});}
  async function restoreDraft(id){return guarded(async check=>{
   if(!center||center.changes().length)fail("CLEAN_BASE_REQUIRED");const r=await httpClient.invoke("draftLoad",{id});check();flags(r);
   if(r.status==="not_found"||r.status==="stale")return r;
   meta(r);if(r.status!=="found"||r.id!==id||r.baseSha!==sha||typeof r.content!=="string")fail("INVALID_DRAFT_RESPONSE");
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(r.content))),v=>v.toString(16).padStart(2,"0")).join("");check();
   if(digest!==r.contentDigest||center.changes().length)fail("INVALID_DRAFT_RESPONSE");
   const next=model.createCenter({data:original,assets:center.assets()}),key=Object.keys(paths).find(k=>paths[k]===r.path),after=JSON.parse(r.content);
   if(key==="intro"){next.applyIntro(model.createCenter({data:{...original,intro:after},assets:center.assets()}).readIntro());}
   else for(const section of key==="ic"?["ic.coords","ic.docs","ic.students"]:[key]){
    const sub=section.slice(3),old=next.select(section),rows=key==="ic"?after[sub]:after;
    if(!Array.isArray(rows)||rows.length<old.length)fail("INVALID_DRAFT_RESPONSE");
    for(let i=0;i<rows.length;i++){if(i<old.length&&same(old[i],rows[i]))continue;const input=Object.fromEntries(model.FIELDS[section].map(k=>[k,rows[i][k]]));if(i<old.length)next.edit(section,section==="domains_info"?old[i].id:i,input);else next.append(section,input);}
   }
   if(!same(next.snapshot()[key],after)||!next.changes().length)fail("INVALID_DRAFT_RESPONSE");center=next;return {...r,center};
  });}
  return Object.freeze({load,prepareEditorial,prepareAdmission,saveDraft,listDrafts,restoreDraft,reset,current:`);
 return s;
}
function editor(s){
 s=once(s,'let section="intro",index=0,dirty=false,admission=null,uiEpoch=0;','let section="intro",index=0,dirty=false,admission=null,uiEpoch=0,savedDraft=null;');
 s=once(s,'  const diff=app.changes();','  const diff=app.changes();if($("draft-save")){const keys=[...new Set(diff.map(d=>d.section.startsWith("ic.")?"ic":d.section))];if(!diff.length||savedDraft&&savedDraft.key!==keys[0])savedDraft=null;$("draft-save").disabled=dirty||pending||keys.length!==1;$("draft-save").textContent=savedDraft?"Salvar nova versão":"Salvar novo rascunho";$("draft-load").disabled=dirty||pending||!!diff.length||!$("draft-choice").value;}');
 s=once(s,'const clear=()=>{uiEpoch++;','const clear=()=>{savedDraft=null;if($("draft-choice")){$("draft-choice").replaceChildren(new Option("Selecione",""));$("draft-status").textContent="";$("draft-save").disabled=true;$("draft-load").disabled=true;}uiEpoch++;');
 s=once(s,'  $("connected-load").addEventListener("click",async()=>{',`  if(localProposalMode&&$("draft-save")){
   const note=t=>$("draft-status").textContent=t;
   const run=async fn=>{if(pending||dirty||!app)return;const v=uiEpoch;lock(true);try{await fn(()=>v===uiEpoch);}catch(e){if(v===uiEpoch)note(e.message==="ONE_FILE_REQUIRED"?"Prepare um conjunto por vez.":"Operação não confirmada. Consulte seus rascunhos antes de repetir.");}finally{lock(false);if(work.hidden)work.inert=true;if(v===uiEpoch&&app){$("draft-save").disabled=dirty||new Set(app.changes().map(d=>d.section.startsWith("ic.")?"ic":d.section)).size!==1;$("draft-load").disabled=dirty||!!app.changes().length||!$("draft-choice").value;}}};
   $("draft-choice").addEventListener("change",()=>{$("draft-load").disabled=dirty||pending||!!app?.changes().length||!$("draft-choice").value;});
   $("draft-list").addEventListener("click",()=>run(async live=>{const rows=await controller.listDrafts();if(!live())return;$("draft-choice").replaceChildren(new Option("Selecione",""));for(const d of rows){const o=new Option(d.path+" · versão "+d.version+(d.stale?" · desatualizado":""),d.id);o.disabled=d.stale===true;$("draft-choice").add(o);}note(rows.length+" rascunho(s) encontrado(s).");}));
   $("draft-save").addEventListener("click",()=>run(async live=>{const key=app.changes()[0].section.split(".")[0],id=savedDraft?.id||crypto.randomUUID(),r=await controller.saveDraft(id,savedDraft?.version||0);if(!live())return;if(r.status==="saved"){savedDraft={id:r.id,version:r.version,key};$("draft-save").textContent="Salvar nova versão";note("Rascunho salvo — versão "+r.version+(r.stale?" · revisão desatualizada":"")+". Nada foi publicado.");}else note(r.status==="conflict"?"Conflito de versão. Consulte seus rascunhos; nada foi sobrescrito.":"Limite de armazenamento atingido.");}));
   $("draft-load").addEventListener("click",()=>run(async live=>{if(app.changes().length)return;const r=await controller.restoreDraft($("draft-choice").value);if(!live())return;if(r.status!=="found"){note("Rascunho indisponível ou desatualizado.");return;}app=r.center;const key=app.changes()[0].section.split(".")[0];savedDraft={id:r.id,version:r.version,key};section=app.changes()[0].section;index=0;for(const id of ["query","domain-filter","year-filter"])$(id).value="";render();note("Rascunho recuperado — versão "+r.version+". Nada foi publicado.");}));
  }
  $("connected-load").addEventListener("click",async()=>{`);
 return s;
}
module.exports={page,transport,client,editor};
