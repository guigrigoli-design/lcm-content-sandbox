"use strict";
const {isDeepStrictEqual:same}=require("node:util");
const {createHash}=require("node:crypto");
const {FIELDS}=require("./model.cjs");
const {sections}=require("./central-inclusions-local.cjs");
const deny=()=>{throw Error("RECOVERY_BLOCKED");};
const at=(rows,section)=>section==="researchers"?rows:rows[section.slice(3)];
function identity(section,row){
  if(section==="ic.docs"){
    const url=new URL(row.link);url.hash="";return url.href;
  }
  const id=new URL(row.lattes).pathname.slice(1);
  if(!/^[0-9]+$/.test(id))deny();
  return id.replace(/^0+(?=\d)/,"");
}
function index(section,rows){
  const map=new Map();
  for(const [i,row] of rows.entries()){
    const id=identity(section,row);
    map.set(id,map.has(id)?-1:i);
  }
  return map;
}
function compare({path,original,draft,snapshot}){
  if(!["data_ic.json","data_researchers.json"].includes(path))deny();
  const live=path==="data_ic.json"?snapshot.data.ic:snapshot.data.researchers;
  const changes=[],operations=[];
  const emit=(info,operation)=>{
    changes.push(info);
    operations.push(operation);
  };
  for(const section of sections(path)){
    const base=at(original,section),edited=at(draft,section),now=at(live,section);
    if(edited.length<base.length)deny();
    const keys=index(section,base),current=index(section,now),proposed=index(section,edited);
    const other=section==="ic.students"?snapshot.data.researchers:section==="researchers"?snapshot.data.ic.students:[];
    const linked=index("researchers",other);
    const photos=section==="researchers"?snapshot.assets.members:snapshot.assets.ic;
    for(const [i,row] of edited.entries()){
      const was=base[i];
      if(same(was,row))continue;
      const key=identity(section,row),record=was?.name||was?.title||row.name||row.title;
      const position=current.get(key),target=now[position];
      const ambiguous=position===-1||proposed.get(key)===-1||keys.get(key)===-1;
      // Existing drafts edit rows in place and append new records at the end.
      // Never use a position from the old snapshot to address the new one.
      if(!was){
        const status=ambiguous?"ambiguous":linked.has(key)?"linked":target?(same(row,target)?"identical":"duplicate"):
          row.photo&&!photos.includes(row.photo)?"photo":"compatible";
        emit({record,section,status,field:"addition",before:null,after:row,current:target??null},{section,addition:row,ordinal:i+1});
        continue;
      }
      const changed=identity(section,was)!==key;
      const blocked=changed?"identity":ambiguous?"ambiguous":linked.has(key)?"linked":!target?"missing":null;
      for(const field of FIELDS[section]){
        const langs=typeof was[field]==="object"?["pt","en","es"]:[null];
        for(const lang of langs){
          const read=x=>lang?x?.[field]?.[lang]:x?.[field];
          const before=read(was),after=read(row),value=changed?null:read(target)??null;
          if(same(before,after))continue;
          const status=blocked||(same(value,after)?"identical":field==="photo"&&!photos.includes(after)?"photo":
            same(before,value)?"compatible":"conflict");
          emit({record,section,field,lang,before,after,current:value,status},{section,position,field,lang,after,ordinal:i+1});
        }
      }
    }
  }
  const digest=createHash("sha256").update(JSON.stringify([path,original,draft,snapshot.sha,live,changes])).digest("hex");
  function select(choices){
    if(!Array.isArray(choices)||choices.length!==changes.length)deny();
    const rows=structuredClone(live),additions=[];
    let count=0;
    for(const [i,change] of changes.entries()){
      const choice=choices[i];
      if(choice==="keep")continue;
      if(choice!=="apply"||!["compatible","conflict"].includes(change.status))deny();
      const {section,addition,position,field,lang,after}=operations[i];
      if(addition)additions.push({section,input:structuredClone(addition)});
      else{
        const dest=at(rows,section)[position];
        if(lang)dest[field][lang]=after;else dest[field]=after;
      }
      count++;
    }
    if(!count)deny();
    // Positions refer only to the immutable source, never to the destination.
    const selections=changes.map(({section,field,lang,status},i)=>
      [section,operations[i].ordinal,field,lang||"-",status,choices[i]].join("|"));
    return {rows,additions,selections};
  }
  return {changes,digest,select};
}
module.exports={compare};
