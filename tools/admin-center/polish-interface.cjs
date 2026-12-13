"use strict";
// Presentation-only transform of reviewed fragments. No authorization or API changes.
const assert=require("node:assert/strict");
function once(s,a,b){assert.equal(s.split(a).length,2,"UI_ANCHOR_CHANGED");return s.replace(a,b);}
function page(html,{host=false}={}){
 const ids=s=>[...s.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]).sort();
 const before=ids(html);
 html=once(html,'<body>','<body class="lcm-admin-page">');
 html=once(html,'<section aria-labelledby="inventory-title"><h2 id="inventory-title">Inventário consolidado</h2>','<section class="inventory-card" aria-labelledby="inventory-title"><details open><summary id="inventory-title">Inventário consolidado</summary>');
 html=once(html,'<p id="total" class="counts"></p></section>','<p id="total" class="counts"></p></details></section>');
 html=once(html,'<button type="button" data-section="ic.coords">','<h2>Iniciação científica</h2><button type="button" data-section="ic.coords">');
 html=once(html,'<h2>Revisão e segurança</h2><button type="button" data-section="governance">Governança</button>','<h2>Revisão e segurança</h2><button type="button" data-section="governance">Governança</button><a class="review-link" href="#connected-prepare">Propostas de alteração</a>');
 html=once(html,'<p class="notice-small">Preparação de propostas sem publicação. Registros de auditoria podem ser persistidos no servidor. A revisão independente e a autorização formal continuam obrigatórias.</p>','<p class="notice-small">Nesta versão, as propostas são apenas preparadas e validadas. Não são gravadas no servidor nem publicadas. A revisão independente e a autorização formal continuam obrigatórias.</p>');
 html=once(html,'<h2>Propostas de alteração</h2>','<h2>Propostas de alteração</h2><p>Para preparar uma proposta, aplique as alterações ao rascunho de um único conjunto de dados por vez. A validação não grava nem publica alterações.</p>');
 html=once(html,'<p id="connected-result" role="status"></p>','');
 html=once(html,'<button id="reset-all" class="secondary" type="button">Descartar todos os rascunhos</button>','<p id="connected-result" role="status"></p><button id="reset-all" class="secondary" type="button">Descartar todos os rascunhos</button>');
 if(host){
  html=once(html,'<p>Identidade e perfil validados. O painel de projetos científicos ainda não está disponível nesta revisão. O MFA é opcional para pesquisadores.</p>','<p>Identidade e perfil validados. A Central Administrativa está disponível somente para administradores autorizados. O MFA é obrigatório para administradores e opcional para pesquisadores.</p>');
  html=once(html,'<div id="institutional-admin" hidden inert><h2>Central Administrativa — DEV</h2><p>Homologação restrita. Somente preparação de propostas.</p>','<div id="institutional-admin" hidden inert><div class="admin-heading"><p class="admin-kicker">LCM · Gestão institucional</p><h2>Central Administrativa — DEV</h2><p>Ambiente restrito de homologação. Preparação de propostas, sem publicação.</p></div>');
 }
 assert.deepEqual(ids(html),before,"UI_ID_DRIFT");return html;
}
function editor(js){
 js=once(js,'(titles[k]||k)+": "+v','(titles[k]||({coords:titles["ic.coords"],docs:titles["ic.docs"],students:titles["ic.students"]})[k]||k)+": "+v');
 js=once(js,'Notícias e eventos são somente leitura nesta fase; não possuem editor integrado homologado.','Esta seção está disponível apenas para consulta nesta revisão.');
 js=once(js,'else if(key==="active")el=select(["true","false"],value===undefined?"false":String(value));','else if(key==="active"){el=select(["true","false"],value===undefined?"false":String(value));el.options[0].textContent="Ativo";el.options[1].textContent="Inativo";}');
 js=once(js,'   el=node(lang||["bio","description"].includes(key)?"textarea":"input");el.value=value??"";','   el=node((lang&&!["title","month","type"].includes(key))||["bio","description"].includes(key)?"textarea":"input");el.value=value??"";');
 js=once(js,'  for(const k of LCMAdmin.FIELDS[section]){\n   if(translated(k)){','  if(LCMAdmin.FIELDS[section].some(translated)){\n   const keys=LCMAdmin.FIELDS[section];\n   for(const k of keys.filter(k=>!translated(k)))$("fields").append(field(k,row[k]));\n   for(const l of Object.keys(langs)){const fs=node("fieldset");fs.append(node("legend",langs[l]));for(const k of keys.filter(translated))fs.append(field(k,row[k]?.[l],l));$("fields").append(fs);}\n   return;\n  }\n  for(const k of LCMAdmin.FIELDS[section]){\n   if(translated(k)){');
 js=once(js,'  $("revision").textContent=diff.length+" alteração(ões) no rascunho"+(dirty?" · formulário não aplicado":"");','  const buckets=new Set(diff.map(d=>d.section.startsWith("ic.")?"ic":d.section));\n  $("revision").textContent=diff.length+" alteração(ões) no rascunho"+(dirty?" · formulário não aplicado":"")+(localProposalMode&&buckets.size>1?" · Há alterações em mais de um conjunto. Prepare um conjunto por vez; descarte as demais alterações antes de preparar.":"");');
 js=once(js,'  const row=app.select(section)[index]||{};','  const row=app.select(section)[index]||{};\n  if(section==="ic.students")$("fields").append(node("p","Aluno de iniciação científica: sem domínio nesta categoria. A classificação é definida somente na proposta de admissão como pesquisador."));\n  if(["researchers","coordinators","emeriti"].includes(section))$("fields").append(node("p","Cadastro público de membros. Alterações neste formulário não criam contas, não alteram permissões e não enviam convites."));');
 js=once(js,'   const li=node("li"),b=node("button",name(r));b.type="button";b.className="record";','   const li=node("li"),b=node("button",name(r));b.type="button";b.className="record";\n   const meta=[r.domain_id?LCMAdmin.DOMAIN_TITLES[r.domain_id]?.pt:null,r.year,section==="theses"?r.type:null].filter(Boolean);\n   if(meta.length){const small=node("small",meta.join(" · "));small.className="record-meta";b.append(small);}');
 js=once(js,'d.fields.join(", ")','d.fields.map(k=>labels[k]||({id:"Identificador",order:"Ordem",downloads:"Downloads históricos",pt:"Português",en:"English",es:"Español"})[k]||k).join(", ")');
 return js;
}
module.exports={page,editor};
