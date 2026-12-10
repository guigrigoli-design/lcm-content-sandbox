(function(factory){
"use strict";
if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
else globalThis.LCMIC=factory(LCMContent);
})(function(safety){
"use strict";
const LANGS=Object.freeze(["pt","en","es"]),PERSON=Object.freeze(["name","role","bio","lattes","photo"]);
const FIELDS=Object.freeze({coords:PERSON,docs:Object.freeze(["title","year","date","link"]),students:Object.freeze(["domain_id","year","join_date",...PERSON])});
const copy=x=>JSON.parse(JSON.stringify(x)),own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const fold=x=>String(x).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
function validDate(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const [y,m,d]=s.split("-").map(Number);if(y<1900||y>2100||m<1||m>12||d<1)return false;
 return new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10)===s;
}
function createIC({data,assets}){
 if(!safety.validate("ic",data)||!Array.isArray(assets)||!assets.every(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x))||new Set(assets).size!==assets.length)throw Error("INVALID_BASELINE");
 const original=copy(data),allowed=new Set(assets);let current=copy(data);
 function section(b){if(!own(FIELDS,b))throw Error("INVALID_SECTION");return current[b];}
 function checked(b,row,prior){
  section(b);const fields=FIELDS[b];
  if(!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).length!==fields.length||!fields.every(k=>own(row,k)))throw Error("INVALID_FIELDS");
  const next=copy(row);
  if(b!=="docs"){
   if((!prior||next.photo!==prior.photo)&&!allowed.has(next.photo))throw Error("PHOTO_NOT_APPROVED");
   if((!prior||next.lattes!==prior.lattes)&&(!/^https:\/\/lattes\.cnpq\.br\/[0-9]{16}$/.test(next.lattes)||!safety.lattes(next.lattes)))throw Error("LATTES_HTTPS_16_REQUIRED");
  }else if((!prior||next.link!==prior.link)&&!safety.link(next.link))throw Error("HTTPS_REQUIRED");
  if(b!=="coords"){
   const dateField=b==="docs"?"date":"join_date";
   if((!prior||next.year!==prior.year)&&(!Number.isSafeInteger(next.year)||next.year<1900||next.year>2100))throw Error("INVALID_YEAR");
   if((!prior||next[dateField]!==prior[dateField])&&!validDate(next[dateField]))throw Error("INVALID_DATE");
  }
  if(b==="students"&&!safety.DOMAIN_IDS.includes(next.domain_id))throw Error("INVALID_DOMAIN");
  return next;
 }
 function commit(b,rows){const next={...current,[b]:rows};if(!safety.validate("ic",next))throw Error("INVALID_CONTENT");current=copy(next);}
 function update(b,index,row){const rows=section(b);if(!Number.isSafeInteger(index)||index<0||index>=rows.length)throw Error("UNKNOWN_RECORD");const next=copy(rows);next[index]=checked(b,row,rows[index]);commit(b,next);}
 function append(b,row){const rows=section(b);commit(b,[...rows,checked(b,row,null)]);}
 function search(b,query="",year="",domain=""){const q=fold(query).trim();return section(b).flatMap((r,index)=>{
  const corpus=b==="docs"?[r.title]:[r.name,...Object.values(r.role),...Object.values(r.bio)];
  return (!q||corpus.some(x=>fold(x).includes(q)))&&(!year||String(r.year)===String(year))&&(!domain||(b==="students"&&String(r.domain_id)===String(domain)))?[{index,row:copy(r)}]:[];
 });}
 function changes(){return Object.keys(FIELDS).flatMap(b=>current[b].flatMap((r,index)=>{
  const prior=original[b][index];if(!prior)return [{section:b,index,operation:"append",fields:[...FIELDS[b]]}];
  const fields=FIELDS[b].filter(k=>k==="role"||k==="bio"?LANGS.some(l=>r[k][l]!==prior[k][l]):r[k]!==prior[k]);
  return fields.length?[{section:b,index,operation:"update",fields}]:[];
 }));}
 function exportReview(){const diff=changes();if(!diff.length)throw Error("NO_CHANGES");return {kind:"lcm-ic-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,bucket:"ic",changes:diff,proposedData:copy(current)};}
 function reset(b){section(b);commit(b,copy(original[b]));}
 return Object.freeze({list:b=>copy(section(b)),search,update,append,changes,exportReview,reset});
}
return Object.freeze({createIC,validDate,FIELDS,LANGS,DOMAIN_IDS:safety.DOMAIN_IDS,DOMAIN_TITLES:safety.DOMAIN_TITLES});
});