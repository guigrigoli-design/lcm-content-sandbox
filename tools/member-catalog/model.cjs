(function(factory){
 "use strict";
 if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
 else globalThis.LCMMembers=factory(LCMContent);
})(function(safety){
"use strict";
const FIELDS=Object.freeze({researchers:Object.freeze(["domain_id","name","role","lattes","photo"]),coordinators:Object.freeze(["name","role","lattes","photo","bio"]),emeriti:Object.freeze(["name","photo","lattes","bio"])});
const LANGS=Object.freeze(["pt","en","es"]);
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const copy=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fold=x=>String(x).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
const positive=x=>Number.isSafeInteger(x)&&x>0;
function createMembers({bucket,rows,domains,assets}){
 if(!own(FIELDS,bucket)||!Array.isArray(rows)||!safety.validate(bucket,rows)||!Array.isArray(domains)||!domains.length||domains.length!==3||!domains.every(x=>safety.DOMAIN_IDS.includes(x))||new Set(domains).size!==domains.length||!Array.isArray(assets)||!assets.every(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x)))throw Error("INVALID_BASELINE");
 const domainSet=new Set(domains),assetSet=new Set(assets),fields=FIELDS[bucket],original=copy(rows);
 if(bucket==="researchers"&&original.some(x=>!domainSet.has(x.domain_id)))throw Error("ORPHAN_DOMAIN");
 let current=copy(original);
 function check(input,previous){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==fields.length||!fields.every(k=>own(input,k)))throw Error("INVALID_FIELDS");
  const row=copy(input);
  if(bucket==="researchers"&&!domainSet.has(row.domain_id))throw Error("INVALID_DOMAIN");
  if(!previous||row.photo!==previous.photo){
   if(!assetSet.has(row.photo))throw Error("PHOTO_NOT_APPROVED");
  }
  if(!previous||row.lattes!==previous.lattes){
   if(typeof row.lattes!=="string"||!/^https:\/\/lattes\.cnpq\.br\/[0-9]{1,16}$/.test(row.lattes)||!safety.lattes(row.lattes))throw Error("HTTPS_LATTES_REQUIRED");
  }
  if(bucket==="coordinators"){
   row.order=previous?previous.order:current.reduce((n,r)=>Math.max(n,r.order),0)+1;
   if(!positive(row.order))throw Error("ORDER_EXHAUSTED");
  }
  return row;
 }
 function commit(next){if(!safety.validate(bucket,next))throw Error("INVALID_CONTENT");current=copy(next);}
 function update(index,input){
  if(!Number.isSafeInteger(index)||index<0||index>=current.length)throw Error("UNKNOWN_RECORD");
  const next=copy(current);next[index]=check(input,current[index]);commit(next);
 }
 function append(input){commit([...current,check(input,null)]);}
 function search(query="",domain=""){
  const q=fold(query).trim();
  return current.flatMap((row,index)=>{
   const corpus=[row.name,...Object.values(row.role||{}),...Object.values(row.bio||{})];
   return (!q||corpus.some(x=>fold(x).includes(q)))&&(!domain||(bucket==="researchers"&&String(row.domain_id)===String(domain)))?[{index,row:copy(row)}]:[];
  });
 }
 function changes(){
  return current.flatMap((row,index)=>{
   const all=bucket==="coordinators"?["order",...fields]:[...fields];
   if(index>=original.length)return [{index,operation:"append",fields:all}];
   const changed=all.filter(k=>(k!=="role"&&k!=="bio")?!same(row[k],original[index][k]):LANGS.some(l=>row[k][l]!==original[index][k][l]));
   return changed.length?[{index,operation:"update",fields:changed}]:[];
  });
 }
 function exportReview(){
  const diff=changes();if(!diff.length)throw Error("NO_CHANGES");
  return {kind:"lcm-members-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,bucket,changes:diff,proposedRows:copy(current)};
 }
 return Object.freeze({list:()=>copy(current),search,update,append,changes,exportReview,reset:()=>{current=copy(original);}});
}
return Object.freeze({createMembers,FIELDS,LANGS,DOMAIN_TITLES:safety.DOMAIN_TITLES});
});