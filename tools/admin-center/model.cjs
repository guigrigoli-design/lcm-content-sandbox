/* Admin-center integration: synthetic fixtures only; never contacts services or changes accounts. */
(function(factory){
 "use strict";
 if(typeof module!=="undefined"&&module.exports)module.exports=factory(
  require("../../js/content-safety.js"),
  require("../academic-catalog/model.cjs"),
  require("../member-catalog/model.cjs"),
  require("../research-structure/model.cjs"),
  require("../ic-catalog/model.cjs"),
  require("../institutional-content/model.cjs"));
 else globalThis.LCMAdmin=factory(LCMContent,LCMAcademicCatalog,LCMMembers,LCMStructure,LCMIC,LCMInstitutional);
})(function(safety,academic,members,structure,ic,institutional){
 "use strict";
 const KEYS=Object.freeze(["intro","news","events","domains_info","researchers","coordinators","emeriti","publications","theses","ic"]);
 const READ_ONLY=Object.freeze([]);
 const EDITORIAL_FIELDS=Object.freeze({news:Object.freeze(["title","desc","image"]),events:Object.freeze(["active","day","month","type","title","desc","time","material_link"])});
 const SECTIONS=Object.freeze(["intro","news","events","researchers","coordinators","emeriti","domains_info","publications","theses","ic.coords","ic.docs","ic.students"]);
 const copy=x=>JSON.parse(JSON.stringify(x));
 const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
 const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const isObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const SPLIT=id=>id.startsWith("ic.")?["ic",id.slice(3)]:[id,null];
 function createCenter({data,assets}){
  if(!isObject(assets)||!["members","domains","ic","news"].every(k=>Array.isArray(assets[k])))throw Error("INVALID_ASSETS");
  const allowed=copy(assets);
  function valid(snapshot){
   if(!isObject(snapshot)||Object.keys(snapshot).length!==KEYS.length||!KEYS.every(k=>own(snapshot,k)&&safety.validate(k,snapshot[k])))return false;
   const ids=snapshot.domains_info.map(d=>d.id);
   if(ids.length!==3||new Set(ids).size!==3||ids.some(id=>!safety.DOMAIN_IDS.includes(id)))return false;
   return [...snapshot.researchers,...snapshot.publications,...snapshot.ic.students].every(r=>ids.includes(r.domain_id));
  }
  if(!valid(data))throw Error("INVALID_BASELINE");
  const original=copy(data);let current=copy(data);
  function select(id){
   if(!SECTIONS.includes(id))throw Error("UNKNOWN_SECTION");
   const [root,sub]=SPLIT(id);
   return copy(sub?current[root][sub]:current[root]);
  }
  function inventory(){
   const domains=current.domains_info.map(d=>({
    id:d.id,title:copy(d.title),
    researchers:current.researchers.filter(r=>r.domain_id===d.id).length,
    publications:current.publications.filter(r=>r.domain_id===d.id).length,
    students:current.ic.students.filter(r=>r.domain_id===d.id).length
   }));
   return {domains,counts:{news:current.news.length,events:current.events.length,researchers:current.researchers.length,
    coordinators:current.coordinators.length,emeriti:current.emeriti.length,publications:current.publications.length,
    theses:current.theses.length,coords:current.ic.coords.length,docs:current.ic.docs.length,students:current.ic.students.length},
    orphans:0};
  }
  function commit(next){if(!valid(next))throw Error("INVALID_SNAPSHOT");current=copy(next);}
  function editorial(id,input,prior,rows){
   const fields=EDITORIAL_FIELDS[id];
   if(!isObject(input)||Object.keys(input).length!==fields.length||!fields.every(k=>own(input,k)))throw Error("INVALID_FIELDS");
   const row=copy(input);
   if(id==="news"){
    if((!prior||row.image!==prior.image)&&!allowed.news.includes(row.image))throw Error("IMAGE_NOT_APPROVED");
   }else{
    if((!prior||row.material_link!==prior.material_link)&&!safety.link(row.material_link))throw Error("HTTPS_REQUIRED");
    row.id=prior?prior.id:rows.reduce((n,r)=>Math.max(n,r.id),0)+1;
    if(!Number.isSafeInteger(row.id))throw Error("ID_EXHAUSTED");
   }
   return row;
  }
  function edit(id,index,input){
   if(!SECTIONS.includes(id)||READ_ONLY.includes(id)||id==="intro")throw Error("NOT_EDITABLE");
   const next=copy(current);
   if(own(EDITORIAL_FIELDS,id)){
    if(!Number.isSafeInteger(index)||index<0||index>=next[id].length)throw Error("UNKNOWN_RECORD");
    next[id][index]=editorial(id,input,next[id][index],next[id]);
   }else if(id==="domains_info"){
    const model=structure.createStructure({domains:next.domains_info,researchers:next.researchers,publications:next.publications,assets:allowed.domains});
    model.update(index,input);next.domains_info=model.list();
   }else if(id.startsWith("ic.")){
    const section=id.slice(3),model=ic.createIC({data:next.ic,assets:allowed.ic});
    model.update(section,index,input);
    next.ic=Object.fromEntries(Object.keys(ic.FIELDS).map(s=>[s,model.list(s)]));
   }else if(own(members.FIELDS,id)){
    const model=members.createMembers({bucket:id,rows:next[id],domains:safety.DOMAIN_IDS,assets:allowed.members});
    model.update(index,input);next[id]=model.list();
   }else if(own(academic.FIELDS,id)){
    const model=academic.createCatalog({bucket:id,rows:next[id]});
    model.update(index,input);next[id]=model.list();
   }else throw Error("NOT_EDITABLE");
   commit(next);
  }
  function append(id,input){
   if(!SECTIONS.includes(id)||READ_ONLY.includes(id)||id==="intro"||id==="domains_info")throw Error("APPEND_DENIED");
   const next=copy(current);
   if(own(EDITORIAL_FIELDS,id))next[id].push(editorial(id,input,null,next[id]));
   else if(id.startsWith("ic.")){
    const section=id.slice(3),model=ic.createIC({data:next.ic,assets:allowed.ic});
    model.append(section,input);next.ic=Object.fromEntries(Object.keys(ic.FIELDS).map(s=>[s,model.list(s)]));
   }else if(own(members.FIELDS,id)){
    const model=members.createMembers({bucket:id,rows:next[id],domains:safety.DOMAIN_IDS,assets:allowed.members});
    model.append(input);next[id]=model.list();
   }else if(own(academic.FIELDS,id)){
    const model=academic.createCatalog({bucket:id,rows:next[id]});
    model.append(input);next[id]=model.list();
   }else throw Error("APPEND_DENIED");
   commit(next);
  }
  function applyIntro(texts){
   const model=institutional.createIntro({intro:current.intro});model.apply(texts);
   const next=model.source(),baseline=institutional.createIntro({intro:original.intro}).read(),normalized=model.read();
   for(const l of institutional.LANGS)if(normalized[l]===baseline[l])next[l]=original.intro[l];
   commit({...current,intro:next});
  }
  function readIntro(){return institutional.createIntro({intro:current.intro}).read();}
  function reset(id){
   if(!SECTIONS.includes(id)||READ_ONLY.includes(id))throw Error("NOT_EDITABLE");
   const next=copy(current),[root,sub]=SPLIT(id);
   if(sub)next.ic[sub]=copy(original.ic[sub]);else next[root]=copy(original[root]);
   commit(next);
  }
  function resetAll(){current=copy(original);}
  function changes(){
   const changed=[];
   for(const id of SECTIONS){
    if(READ_ONLY.includes(id))continue;
    if(id==="intro"){
     for(const language of institutional.LANGS)if(current.intro[language]!==original.intro[language])
      changed.push({section:id,language,operation:"update",fields:[language]});
     continue;
    }
    const [root,sub]=SPLIT(id),a=sub?original[root][sub]:original[root],b=sub?current[root][sub]:current[root];
    for(let index=0;index<b.length;index++){
     if(index>=a.length){changed.push({section:id,index,operation:"append",fields:Object.keys(b[index])});continue;}
     const fields=Object.keys(b[index]).filter(k=>!same(a[index][k],b[index][k]));
     if(fields.length)changed.push({section:id,index,operation:"update",fields});
    }
   }
   return changed;
  }
  function exportReview(){
   const diff=changes();if(!diff.length)throw Error("NO_CHANGES");
   const sections=[...new Set(diff.map(d=>d.section))];
   return {kind:"lcm-admin-center-synthetic-review-v1",syntheticOnly:true,requiresHumanReview:true,
    writeEnabled:false,source:"sandbox-fixtures-only",changes:diff,
    proposedSections:Object.fromEntries(sections.map(id=>[id,select(id)])),referenceInventory:inventory()};
  }
  return Object.freeze({sections:SECTIONS,readOnly:READ_ONLY,select,readIntro,edit,append,applyIntro,inventory,
   changes,exportReview,reset,resetAll,snapshot:()=>copy(current),assets:()=>copy(allowed)});
 }
 return Object.freeze({createCenter,SECTIONS,READ_ONLY,DOMAIN_TITLES:safety.DOMAIN_TITLES,
  FIELDS:Object.freeze({...EDITORIAL_FIELDS,...members.FIELDS,...academic.FIELDS,domains_info:structure.FIELDS,
   "ic.coords":ic.FIELDS.coords,"ic.docs":ic.FIELDS.docs,"ic.students":ic.FIELDS.students})});
});