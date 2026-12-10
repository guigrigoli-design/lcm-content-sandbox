/* Fictional data only; not a copy of institutional records. */
(function(){
 const tr=(pt,en,es)=>({pt,en,es});
 const domain=(id,pt,en,es,image)=>({id,title:tr(pt,en,es),description:tr("Descrição fictícia.","Fictional description.","Descripción ficticia."),image});
 const person=(domain_id,n)=>({domain_id,name:"Pesquisador sintético "+n,role:tr("Função fictícia","Fictional role","Función ficticia"),lattes:"https://lattes.cnpq.br/000000000000000"+n,photo:"synthetic-portrait.png"});
 const paper=(subarea_id,n)=>({subarea_id,title:"Artigo fictício "+n,authors:"Autor sintético",journal:"Revista fictícia",year:"2025",link:"https://example.invalid/paper-"+n,downloads:0});
 const data={domains:[domain(1,"Domínio fictício Álfa","Fictional domain Alpha","Dominio ficticio Alfa","synthetic-domain-a.png"),domain(2,"Domínio fictício Beta","Fictional domain Beta","Dominio ficticio Beta","synthetic-domain-b.png"),domain(3,"Domínio fictício Gama","Fictional domain Gamma","Dominio ficticio Gamma","synthetic-domain-c.png")],researchers:[person(1,1),person(1,2),person(3,3)],publications:[paper(1,1),paper(2,2),paper(4,3),paper(4,4)],assets:["synthetic-domain-a.png","synthetic-domain-b.png","synthetic-domain-c.png"]};
 if(typeof module!=="undefined"&&module.exports)module.exports=data;
 else globalThis.LCMStructureFixtures=data;
})();