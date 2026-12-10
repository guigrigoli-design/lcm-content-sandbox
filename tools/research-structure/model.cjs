(function(factory){
"use strict";
if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
else globalThis.LCMStructure=factory(LCMContent);
})(function(safety){
"use strict";
const LANGS=Object.freeze(["pt","en","es"]),FIELDS=Object.freeze(["title","description","image"]);
const copy=x=>JSON.parse(JSON.stringify(x)),own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const fold=x=>String(x).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
function createStructure({domains,researchers,publications,assets}){
 if(!safety.validate("domains_info",domains)||!safety.validate("researchers",researchers)||!safety.validate("publications",publications)||!Array.isArray(assets)||!assets.every(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x))||new Set(assets).size!==assets.length)throw Error("INVALID_BASELINE");
 const original=copy(domains),people=copy(researchers),papers=copy(publications),allowed=new Set(assets);
 let current=copy(original);
 function inventory(rows){
  const ids=new Set(rows.map(d=>d.id)),counts=new Map(rows.map(d=>[d.id,0])),orphans=[];
  people.forEach((p,index)=>{if(ids.has(p.domain_id))counts.set(p.domain_id,counts.get(p.domain_id)+1);else orphans.push({index,domain_id:p.domain_id});});
  const subareas=new Map();for(const p of papers)subareas.set(p.subarea_id,(subareas.get(p.subarea_id)||0)+1);
  return {domains:rows.map(d=>({id:d.id,researchers:counts.get(d.id)})),orphanResearchers:orphans,subareaGroups:[...subareas].sort((a,b)=>a[0]-b[0]).map(([id,publications])=>({id,publications})),mappingStatus:"NOT_DEFINED",researcherTotal:people.length,publicationTotal:papers.length};
 }
 if(inventory(current).orphanResearchers.length)throw Error("ORPHAN_BASELINE");
 function check(input,prior,id){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==FIELDS.length||!FIELDS.every(k=>own(input,k)))throw Error("INVALID_FIELDS");
  const d={id,...copy(input)};
  if((!prior||d.image!==prior.image)&&!allowed.has(d.image))throw Error("IMAGE_NOT_APPROVED");
  return d;
 }
 function commit(next){if(!safety.validate("domains_info",next)||inventory(next).orphanResearchers.length)throw Error("INVALID_STRUCTURE");current=copy(next);}
 function update(id,input){
  const index=current.findIndex(x=>x.id===id);if(index<0)throw Error("UNKNOWN_DOMAIN");
  const next=copy(current);next[index]=check(input,current[index],id);commit(next);
 }
 function append(input){
  const id=current.reduce((max,x)=>Math.max(max,x.id),0)+1;
  if(!Number.isSafeInteger(id))throw Error("ID_EXHAUSTED");
  commit([...current,check(input,null,id)]);return id;
 }
 function changes(){
  return current.flatMap((d,index)=>{
   if(index>=original.length)return [{id:d.id,operation:"append",fields:["id",...FIELDS]}];
   const old=original[index],fields=FIELDS.filter(k=>k==="image"?d[k]!==old[k]:LANGS.some(l=>d[k][l]!==old[k][l]));
   return fields.length?[{id:d.id,operation:"update",fields}]:[];
  });
 }
 function search(query=""){const q=fold(query).trim();return copy(current.filter(d=>!q||[d.id,...Object.values(d.title),...Object.values(d.description)].some(x=>fold(x).includes(q))));}
 function exportReview(){const diff=changes();if(!diff.length)throw Error("NO_CHANGES");return {kind:"lcm-structure-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,bucket:"domains_info",changes:diff,proposedRows:copy(current),referenceInventory:inventory(current)};}
 return Object.freeze({list:()=>copy(current),inventory:()=>inventory(current),search,update,append,changes,exportReview,reset:()=>{current=copy(original);}});
}
return Object.freeze({createStructure,LANGS,FIELDS});
});