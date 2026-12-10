/* Deliberately synthetic; no institutional titles, names, files or identifiers. */
(function(){
 const data={
 publications:[
  {subarea_id:1,title:"Artigo fictício de logística",authors:"Autor sintético A",journal:"Revista fictícia",year:"2025",link:"https://example.invalid/article-a",downloads:7},
  {subarea_id:2,title:"Artigo fictício de estratégia",authors:"Autor sintético B",journal:"Revista fictícia",year:"2024",link:"https://example.invalid/article-b",downloads:2}
 ],
 theses:[
  {type:"Tese",year:2025,title:"Tese fictícia de defesa",researcher:"Pesquisador sintético A",file_link:"synthetic-legacy.pdf",downloads:3},
  {type:"Dissertação",year:2024,title:"Dissertação fictícia de logística",researcher:"Pesquisador sintético B",file_link:"https://example.invalid/thesis-b",downloads:1}
 ]};
 if(typeof module!=="undefined"&&module.exports)module.exports=data;
 else globalThis.LCMAcademicFixtures=data;
})();