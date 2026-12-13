"use strict";
const tr=s=>({pt:s,en:s+" EN",es:s+" ES"});
const person=(name,n,ic=false)=>({name,lattes:"https://lattes.cnpq.br/"+String(900+n).padStart(16,"0"),
  photo:ic?"synthetic-ic-b.png":"synthetic-portrait-a.png"});
const role=tr("Função de teste"),bio=tr("Biografia de teste");
module.exports=[
  ["data_news.json","Notícias","news",{title:tr("Oficina de pesquisa"),desc:tr("Atividade de teste"),image:"synthetic-news.png"}],
  ["data_events.json","Eventos","events",{active:true,day:"18",month:tr("Maio"),type:tr("Seminário"),title:tr("Encontro anual"),desc:tr("Evento de teste"),time:"14:00",material_link:"https://example.invalid/event-18"}],
  ["data_researchers.json","Pesquisadores","researchers",{domain_id:3,...person("Pesquisador Delta",1),role}],
  ["data_coordinators.json","Coordenadores","coordinators",{...person("Coordenadora Delta",2),role,bio}],
  ["data_emeriti.json","Pesquisadores eméritos","emeriti",{...person("Emérito Delta",3),bio}],
  ["data_publications.json","Publicações científicas","publications",{domain_id:2,title:"Publicação Delta",authors:"Autora de teste",journal:"Revista de teste",year:"2026",link:"https://example.invalid/paper-new"}],
  ["data_theses.json","Teses e dissertações","theses",{type:"Tese",title:"Tese Delta",year:2026,researcher:"Pessoa de teste",file_link:"https://example.invalid/thesis-new"}],
  ["data_theses.json","Teses e dissertações","theses",{type:"Dissertação",title:"Dissertação Delta",year:2026,researcher:"Pessoa de teste",file_link:"https://example.invalid/msc-new"}],
  ["data_ic.json","Iniciação científica","ic.coords",{...person("Orientador Delta",4,true),role,bio}],
  ["data_ic.json","Iniciação científica","ic.docs",{title:"Edital Delta",year:2026,date:"2026-04-30",link:"https://example.invalid/docs-new"}],
  ["data_ic.json","Iniciação científica","ic.students",{...person("Aluno Delta",5,true),role,bio,year:2026,join_date:"2026-06-01"}]
];
