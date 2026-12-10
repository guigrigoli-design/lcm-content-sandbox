/* Invented labels and placeholder references only; never resolve or load them. */
(function(){
 const tr=(pt,en,es)=>({pt,en,es});
 const data={
 domains:[1,2,3],assets:["synthetic-portrait-a.png","synthetic-portrait-b.png"],
 researchers:[
 {domain_id:1,name:"Pesquisador sintético Álfa",role:tr("Doutor fictício","Fictional PhD","Doctor ficticio"),lattes:"http://lattes.cnpq.br/0000000000000000",photo:"img/researchers/synthetic-legacy.png"},
 {domain_id:2,name:"Pesquisador sintético Beta",role:tr("Mestrando fictício","Fictional graduate student","Estudiante ficticio"),lattes:"https://lattes.cnpq.br/0000000000000001",photo:"synthetic-portrait-b.png"}],
 coordinators:[{order:3,name:"Coordenador sintético",role:tr("Coordenação fictícia","Fictional coordination","Coordinación ficticia"),lattes:"https://lattes.cnpq.br/0000000000000002",photo:"synthetic-portrait-a.png",bio:tr("Biografia fictícia.","Fictional biography.","Biografía ficticia.")}],
 emeriti:[{name:"Emérito sintético",photo:"synthetic-portrait-b.png",lattes:"http://lattes.cnpq.br/0000000000000003",bio:tr("Biografia fictícia.","Fictional biography.","Biografía ficticia.")}]
 };
 if(typeof module!=="undefined"&&module.exports)module.exports=data;
 else globalThis.LCMMembersFixtures=data;
})();