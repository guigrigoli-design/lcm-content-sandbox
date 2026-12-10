/* Fictional data, no institutional personal records or reachable references. */
(function(){
 const tr=(pt,en,es)=>({pt,en,es});
 const person=(name,n)=>({name,role:tr("Função fictícia","Fictional role","Función ficticia"),bio:tr("Biografia fictícia.","Fictional biography.","Biografía ficticia."),lattes:"https://lattes.cnpq.br/000000000000000"+n,photo:"synthetic-ic-a.png"});
 const data={coords:[person("Orientador sintético",1)],docs:[{title:"Edital fictício",year:2025,date:"2025-02-28",link:"https://example.invalid/edital"}],students:[{...person("Aluno sintético Álfa",2),year:2026,join_date:"2026-03-14",domain_id:1},{...person("Aluno sintético Beta",3),year:2026,join_date:"2026-04-19",domain_id:3}]};
 const fixture={data,assets:["synthetic-ic-a.png","synthetic-ic-b.png"]};
 if(typeof module!=="undefined"&&module.exports)module.exports=fixture;
 else globalThis.LCMICFixtures=fixture;
})();