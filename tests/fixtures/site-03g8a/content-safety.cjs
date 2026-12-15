/* Public data boundary: no arbitrary HTML, script, style or attribute interpolation. */
const LCMContent=(()=>{
 "use strict";
 const escape=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const intro=value=>escape(value).replace(/&lt;br\s*\/?&gt;/gi,"<br>");
 const text=(v,max=12000,allowBr=false)=>typeof v==="string"&&v.length<=max&&v.trim().length>0&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)&&!/<\s*[!/?a-z]/i.test(allowBr?v.replace(/<br\s*\/?>/gi,""):v);
 const localImage=v=>typeof v==="string"&&/^(?:\.\/|img\/researchers\/)?[a-z0-9_-]+\.png(?:\?v=[0-9]+)?$/.test(v.trim())?v.trim().replace(/^(?:\.\/|img\/researchers\/)/,""):"";
 function external(v,kind="link"){
  if(typeof v!=="string")return "";
  const s=v.trim();
  if(!/^https?:\/\//i.test(s)||/[\s\u0000-\u001f\u007f\\<>"']/.test(s))return "";
  try{
   const u=new URL(s);
   if(u.username||u.password)return "";
   if(u.protocol!=="https:"&&!(kind==="lattes"&&u.protocol==="http:"&&u.hostname==="lattes.cnpq.br"&&!u.port))return "";
   if(kind==="lattes"&&(u.hostname!=="lattes.cnpq.br"||u.port||!/^\/[0-9]{1,16}$/.test(u.pathname)))return "";
   if(kind==="image"&&(u.hostname!=="images.unsplash.com"||u.port))return "";
   return u.href;
  }catch{return "";}
 }
 const image=v=>localImage(v)||external(v,"image")||"brasao-lcm.png";
 const link=v=>external(v);
 const lattes=v=>external(v,"lattes");
 const localPdf=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]+\.pdf$/.test(v.trim());
 const lang=(v,allowBr=false)=>record(v,{pt:x=>text(x,12000,allowBr),en:x=>text(x,12000,allowBr),es:x=>text(x,12000,allowBr)});
 const int=v=>Number.isSafeInteger(v)&&v>=0;
 const positive=v=>int(v)&&v>0;
 const year=v=>((typeof v==="string"&&/^[0-9]{4}$/.test(v))||Number.isSafeInteger(v))&&Number(v)>=1900&&Number(v)<=2100;
 const date=v=>typeof v==="string"&&/^(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})$/.test(v);
 const media=v=>!!(localImage(v)||external(v,"image"));
 const cv=v=>!!lattes(v);
 const doc=v=>!!link(v)||localPdf(v);
 function record(v,fields){
  return v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===Object.keys(fields).length&&Object.entries(fields).every(([k,check])=>Object.prototype.hasOwnProperty.call(v,k)&&check(v[k]));
 }
 const array=(v,check)=>Array.isArray(v)&&v.length<=10000&&v.every(check);
 const person={name:v=>text(v,300),role:lang,lattes:cv,photo:media};
 const bio={...person,bio:lang};
 const schemas={
  intro:v=>lang(v,true),
  news:v=>array(v,x=>record(x,{title:lang,desc:lang,image:media})),
  events:v=>array(v,x=>record(x,{id:positive,active:x=>typeof x==="boolean",day:x=>typeof x==="string"&&/^\d{1,2}$/.test(x)&&Number(x)>=1&&Number(x)<=31,month:lang,type:lang,title:lang,desc:lang,time:x=>text(x,100),material_link:doc}))&&unique(v,"id"),
  domains_info:v=>array(v,x=>record(x,{id:positive,title:lang,description:lang,image:media}))&&unique(v,"id"),
  coordinators:v=>array(v,x=>record(x,{order:positive,...bio}))&&unique(v,"order"),
  emeriti:v=>array(v,x=>record(x,{name:person.name,photo:media,lattes:cv,bio:lang})),
  researchers:v=>array(v,x=>record(x,{domain_id:positive,...person})),
  publications:v=>array(v,x=>record(x,{subarea_id:positive,title:text,authors:text,journal:text,year,link:x=>!!link(x),downloads:int})),
  theses:v=>array(v,x=>record(x,{type:text,year,title:text,researcher:text,file_link:doc,downloads:int})),
  ic:v=>record(v,{coords:x=>array(x,y=>record(y,bio)),docs:x=>array(x,y=>record(y,{title:text,year,date,link:doc})),students:x=>array(x,y=>record(y,{...bio,year,join_date:date}))})
 };
 function unique(v,k){return new Set(v.map(x=>x[k])).size===v.length;}
 function validate(key,value){return Object.prototype.hasOwnProperty.call(schemas,key)&&schemas[key](value)===true;}
 return Object.freeze({escape,intro,localImage,image,link,lattes,validate});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=LCMContent;
