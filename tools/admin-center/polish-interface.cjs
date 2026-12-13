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
 html=once(html,'<h2>Revisão e segurança</h2><button type="button" data-section="governance">Governança</button>','<h2>Revisão e segurança</h2><button type="button" data-section="governance">Governança</button><a class="review-link" href="#connected-prepare">Propostas de alteração</a>');
 html=once(html,'<p class="notice-small">Preparação de propostas sem publicação. Registros de auditoria podem ser persistidos no servidor. A revisão independente e a autorização formal continuam obrigatórias.</p>','<p class="notice-small">Nesta versão, as propostas são apenas preparadas e validadas. Não são gravadas no servidor nem publicadas. A revisão independente e a autorização formal continuam obrigatórias.</p>');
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
 return js;
}
module.exports={page,editor};
