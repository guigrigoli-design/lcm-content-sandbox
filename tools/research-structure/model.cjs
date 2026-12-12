(function(factory){
"use strict";
if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
else globalThis.LCMStructure=factory(LCMContent);
})(function(safety){
"use strict";
const LANGS=Object.freeze(["pt","en","es"]),FIELDS=Object.freeze(["description","image"]);
const copy=x=>JSON.parse(JSON.stringify(x)),own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const fold=x=>String(x).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
function createStructure({domains,researchers,publications,assets}){
 if(!safety.validate("domains_info",domains)||!safety.validate("researchers",researchers)||!safety.validate("publications",publications)||!Array.isArray(assets)||!assets.every(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x))||new Set(assets).size!==assets.length)throw Error("INVALID_BASELINE");
 const original=copy(domains),people=copy(researchers),papers=copy(publications),allowed=new Set(assets);
 let current=copy(original);
 function inventory(rows){
  const ids=new Set(rows.map(d=>d.id)),counts=new Map(rows.map(d=>[d.id,0])),orphans=[];
  people.forEach((p,index)=>{if(ids.has(p.domain_id))counts.set(p.domain_id,counts.get(p.domain_id)+1);else orphans.push({index,domain_id:p.domain_id});});
  const pubCounts=new Map(rows.map(d=>[d.id,0])),orphanPublications=[]; papers.forEach((p,index)=>{if(ids.has(p.domain_id))pubCounts.set(p.domain_id,pubCounts.get(p.domain_id)+1);else orphanPublications.push({index,domain_id:p.domain_id});});
  return {domains:rows.map(d=>({id:d.id,researchers:counts.get(d.id),publications:pubCounts.get(d.id)})),orphanResearchers:orphans,orphanPublications,researcherTotal:people.length,publicationTotal:papers.length};
 }
 if(inventory(current).orphanResearchers.length||inventory(current).orphanPublications.length)throw Error("ORPHAN_BASELINE");
 function check(input,prior,id){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==FIELDS.length||!FIELDS.every(k=>own(input,k)))throw Error("INVALID_FIELDS");
  const d={id,title:copy(safety.DOMAIN_TITLES[id]),...copy(input)};
  if((!prior||d.image!==prior.image)&&!allowed.has(d.image))throw Error("IMAGE_NOT_APPROVED");
  return d;
 }
 function commit(next){if(!safety.validate("domains_info",next)||inventory(next).orphanResearchers.length||inventory(next).orphanPublications.length)throw Error("INVALID_STRUCTURE");current=copy(next);}
 function update(id,input){
  const index=current.findIndex(x=>x.id===id);if(index<0)throw Error("UNKNOWN_DOMAIN");
  const next=copy(current);next[index]=check(input,current[index],id);commit(next);
 }
 function changes(){
  return current.flatMap((d,index)=>{
   const old=original[index],fields=FIELDS.filter(k=>k==="image"?d[k]!==old[k]:LANGS.some(l=>d[k][l]!==old[k][l]));
   return fields.length?[{id:d.id,operation:"update",fields}]:[];
  });
 }
 function search(query=""){const q=fold(query).trim();return copy(current.filter(d=>!q||[d.id,...Object.values(d.title),...Object.values(d.description)].some(x=>fold(x).includes(q))));}
 function exportReview(){const diff=changes();if(!diff.length)throw Error("NO_CHANGES");return {kind:"lcm-structure-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,bucket:"domains_info",changes:diff,proposedRows:copy(current),referenceInventory:inventory(current)};}
 return Object.freeze({list:()=>copy(current),inventory:()=>inventory(current),search,update,changes,exportReview,reset:()=>{current=copy(original);}});
}
return Object.freeze({createStructure,LANGS,FIELDS,DOMAIN_TITLES:safety.DOMAIN_TITLES});
});