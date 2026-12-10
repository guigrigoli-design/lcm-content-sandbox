(function(factory){
 "use strict";
 if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
 else globalThis.LCMAcademicCatalog=factory(LCMContent);
})(function(safety){
"use strict";
const TYPES=Object.freeze(["Tese","Dissertação","TCC"]);
const GROUPS=safety.DOMAIN_IDS;
const FIELDS=Object.freeze({publications:Object.freeze(["domain_id","title","authors","journal","year","link"]),theses:Object.freeze(["type","year","title","researcher","file_link"])});
const copy=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const fold=x=>String(x).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
function createCatalog({bucket,rows}){
 if(!own(FIELDS,bucket)||!Array.isArray(rows)||!safety.validate(bucket,rows))throw Error("INVALID_BASELINE");
 const fields=FIELDS[bucket], original=copy(rows);let current=copy(rows);
 function check(input,previous){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==fields.length||!fields.every(k=>own(input,k)))throw Error("INVALID_FIELDS");
  const row=copy(input);
  if(bucket==="publications"){
   if(!GROUPS.includes(row.domain_id))throw Error("INVALID_DOMAIN");
   if(typeof row.year!=="string"||!/^\d{4}$/.test(row.year))throw Error("INVALID_YEAR_TYPE");
  }else{
   if(!TYPES.includes(row.type))throw Error("INVALID_THESIS_TYPE");
   if(!Number.isSafeInteger(row.year))throw Error("INVALID_YEAR_TYPE");
  }
  const linkField=bucket==="publications"?"link":"file_link";
  if((!previous||row[linkField]!==previous[linkField])&&!safety.link(row[linkField]))throw Error("HTTPS_REQUIRED");
  // Existing download metadata is not editable and must not be presented as actual analytics.
  row.downloads=previous?previous.downloads:0;
  return row;
 }
 function commit(next){if(!safety.validate(bucket,next))throw Error("INVALID_CONTENT");current=copy(next);}
 function update(index,input){
  if(!Number.isSafeInteger(index)||index<0||index>=current.length)throw Error("UNKNOWN_RECORD");
  const next=copy(current);next[index]=check(input,current[index]);commit(next);
 }
 function append(input){commit([...current,check(input,null)]);}
 function search(query="",year="",group=""){
  const q=fold(query).trim();
  return current.flatMap((row,index)=>{
   const g=bucket==="publications"?row.domain_id:row.type;
   const corpus=bucket==="publications"?[row.title,row.authors,row.journal]:[row.title,row.researcher];
   return (!q||corpus.some(x=>fold(x).includes(q)))&&(!year||String(row.year)===String(year))&&(!group||String(g)===String(group))?[{index,row:copy(row)}]:[];
  });
 }
 function changes(){
  return current.flatMap((row,index)=>{
   if(index>=original.length)return [{index,operation:"append",fields:[...fields]}];
   const changed=fields.filter(k=>!same(row[k],original[index][k]));
   return changed.length?[{index,operation:"update",fields:changed}]:[];
  });
 }
 function exportReview(){
  const diff=changes();if(!diff.length)throw Error("NO_CHANGES");
  // Not a writer envelope: no path, baseSha, content, approval or credentials.
  return {kind:"lcm-academic-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,bucket,changes:diff,proposedRows:copy(current)};
 }
 return Object.freeze({list:()=>copy(current),search,update,append,changes,exportReview,reset:()=>{current=copy(original);}});
}
return Object.freeze({createCatalog,FIELDS,TYPES,GROUPS,DOMAIN_TITLES:safety.DOMAIN_TITLES});
});