/* Fictional data only; not a copy of institutional records. */
(function(){
 const tr=(pt,en,es)=>({pt,en,es});
 const domain=(id,pt,en,es,image)=>({id,title:tr(pt,en,es),description:tr("Descrição fictícia.","Fictional description.","Descripción ficticia."),image});
 const person=(domain_id,n)=>({domain_id,name:"Pesquisador sintético "+n,role:tr("Função fictícia","Fictional role","Función ficticia"),lattes:"https://lattes.cnpq.br/000000000000000"+n,photo:"synthetic-portrait.png"});
 const paper=(domain_id,n)=>({domain_id,title:"Artigo fictício "+n,authors:"Autor sintético",journal:"Revista fictícia",year:"2025",link:"https://example.invalid/paper-"+n,downloads:0});
 const data={domains:[domain(1,"Domínio 1 - Ciência, Tecnologia e Inovação","Domain 1 - Science, Technology and Innovation","Dominio 1 - Ciencia, Tecnología e Innovación","synthetic-domain-a.png"),domain(2,"Domínio 2 - Preparo e Emprego","Domain 2 - Readiness and Employment","Dominio 2 - Preparación y Empleo","synthetic-domain-b.png"),domain(3,"Domínio 3 - Ambiente Estratégico","Domain 3 - Strategic Environment","Dominio 3 - Ambiente Estratégico","synthetic-domain-c.png")],researchers:[person(1,1),person(1,2),person(3,3)],publications:[paper(1,1),paper(2,2),paper(3,3),paper(3,4)],assets:["synthetic-domain-a.png","synthetic-domain-b.png","synthetic-domain-c.png"]};
 if(typeof module!=="undefined"&&module.exports)module.exports=data;
 else globalThis.LCMStructureFixtures=data;
})();