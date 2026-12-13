"use strict";
// Additional paths are editorial only. Execution remains restricted to news and events.
const {validate}=require("../../js/content-safety.js");
const catalogs=Object.freeze({
  "data_intro.json":["intro","Apresentação institucional"],
  "data_domains.json":["domains_info","Domínios de pesquisa"],
  "data_researchers.json":["researchers","Pesquisadores"],
  "data_coordinators.json":["coordinators","Coordenadores"],
  "data_emeriti.json":["emeriti","Pesquisadores eméritos"],
  "data_publications.json":["publications","Publicações científicas"],
  "data_theses.json":["theses","Teses e dissertações"],
  "data_ic.json":["ic","Iniciação científica"]
});
for(const entry of Object.values(catalogs))Object.freeze(entry);
const additional=path=>typeof path==="string"&&Object.hasOwn(catalogs,path);
const allowed=(path,role)=>["data_news.json","data_events.json"].includes(path)||(role==="approve"&&additional(path));
function validEdit(path,before,value){
  if(!additional(path))return ["data_news.json","data_events.json"].includes(path)&&Array.isArray(value)&&value.length===before.length&&before.every((r,i)=>r.id===value[i]?.id);
  const [key]=catalogs[path];
  if(!validate(key,value))return false;
  if(key==="intro")return true;
  if(key==="ic")return ["coords","docs","students"].every(k=>before[k].length===value[k].length);
  return before.length===value.length&&before.every((r,i)=>
    ["id","order","downloads"].every(field=>r[field]===value[i][field]));
}
module.exports={catalogs,additional,allowed,validEdit};
