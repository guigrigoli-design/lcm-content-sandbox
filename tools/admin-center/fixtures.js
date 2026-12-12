/* Unified, deliberately fictional baseline; no institutional records, credentials or live URLs. */
(function(factory){
 "use strict";
 if(typeof module!=="undefined"&&module.exports)module.exports=factory(
  require("../academic-catalog/fixtures.js"),
  require("../member-catalog/fixtures.js"),
  require("../research-structure/fixtures.js"),
  require("../ic-catalog/fixtures.js"),
  require("../institutional-content/fixtures.js"));
 else globalThis.LCMAdminFixtures=factory(
  globalThis.LCMAcademicFixtures,globalThis.LCMMembersFixtures,
  globalThis.LCMStructureFixtures,globalThis.LCMICFixtures,globalThis.LCMInstitutionalFixtures);
})(function(a,m,s,i,t){
 "use strict";
 const copy=x=>JSON.parse(JSON.stringify(x));
 const tr=(pt,en,es)=>({pt,en,es});
 return {
  data:copy({
   intro:t.intro,
   news:[{title:tr("Notícia fictícia de homologação","Synthetic test news","Noticia ficticia de prueba"),
    desc:tr("Registro artificial, sem conteúdo institucional.","Artificial record, no institutional content.","Registro artificial, sin contenido institucional."),
    image:"sandbox-fixture.png"}],
   events:[{id:1,active:true,day:"15",month:tr("Janeiro","January","Enero"),
    type:tr("Teste","Test","Prueba"),title:tr("Evento fictício","Synthetic event","Evento ficticio"),
    desc:tr("Apenas homologação.","Test only.","Solo prueba."),
    time:"10:00",material_link:"https://example.invalid/sandbox"}],
   domains_info:s.domains,
   researchers:m.researchers,
   coordinators:m.coordinators,
   emeriti:m.emeriti,
   publications:a.publications,
   theses:a.theses,
   ic:i.data
  }),
  assets:copy({members:m.assets,domains:s.assets,ic:i.assets,news:["sandbox-fixture.png","synthetic-news.png"]})
 };
});