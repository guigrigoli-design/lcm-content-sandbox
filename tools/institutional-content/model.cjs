(function(factory){
"use strict";
if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
else globalThis.LCMInstitutional=factory(LCMContent);
})(function(safety){
"use strict";
const LANGS=Object.freeze(["pt","en","es"]),copy=x=>JSON.parse(JSON.stringify(x));
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const exact=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===3&&LANGS.every(k=>own(x,k)&&typeof x[k]==="string");
const normalize=s=>s.replace(/\r\n?/g,"\n");
const plain=s=>normalize(s.replace(/<br\s*\/?>/gi,"\n"));
function encode(s){
 if(typeof s!=="string"||/<\s*[!/?a-z]/i.test(s)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s))throw Error("PLAIN_TEXT_REQUIRED");
 return normalize(s).replace(/\n/g,"<br>");
}
function createIntro({intro}){
 if(!exact(intro)||!safety.validate("intro",intro))throw Error("INVALID_BASELINE");
 const original=copy(intro);let current=copy(intro);
 function read(){return Object.fromEntries(LANGS.map(l=>[l,plain(current[l])]));}
 function apply(texts){
  if(!exact(texts))throw Error("INVALID_LANGUAGES");
  const next=copy(current);
  for(const l of LANGS){
   const t=normalize(texts[l]);
   // Keep historical source bytes for unchanged text or a return to original text.
   if(t===plain(current[l]))continue;
   next[l]=t===plain(original[l])?original[l]:encode(t);
  }
  if(!safety.validate("intro",next))throw Error("INVALID_CONTENT");
  current=copy(next);
 }
 function changes(){return LANGS.filter(l=>current[l]!==original[l]).map(l=>({language:l,operation:"update",beforeLength:original[l].length,afterLength:current[l].length}));}
 function exportReview(){
  const diff=changes();if(!diff.length)throw Error("NO_CHANGES");
  return {kind:"lcm-intro-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,bucket:"intro",changes:diff,proposedData:copy(current)};
 }
 return Object.freeze({read,source:()=>copy(current),apply,changes,exportReview,reset:()=>{current=copy(original);}});
}
return Object.freeze({createIntro,LANGS});
});