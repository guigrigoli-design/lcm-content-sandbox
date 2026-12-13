"use strict";
const {createCenter,FIELDS}=require("./model.cjs");
const {catalogs}=require("../content-review/editorial-catalogs.cjs");
const {isDeepStrictEqual:same}=require("node:util");
const names=new Map([
  ["news","notícia"],["events","evento"],["researchers","pesquisador"],
  ["coordinators","coordenador"],["emeriti","pesquisador emérito"],
  ["publications","publicação"],["theses","tese ou dissertação"],
  ["ic.coords","orientador"],["ic.docs","documento"],["ic.students","aluno"]
]);
const bucket=path=>path==="data_news.json"?"news":path==="data_events.json"?"events":catalogs[path]?.[0];
function sections(path){
  const key=bucket(path);
  return key==="ic"?["ic.coords","ic.docs","ic.students"]:names.has(key)?[key]:[];
}
function forms(path,assets){
  return sections(path).map(section=>{
    const choices={};
    if(section==="news")choices.image=assets.news;
    if(FIELDS[section].includes("photo"))choices.photo=section.startsWith("ic.")?assets.ic:assets.members;
    if(section==="theses")choices.type=["Tese","Dissertação","TCC"];
    const fields=FIELDS[section].map(key=>{
      let type="text";
      if(["desc","month","role","bio"].includes(key)||(["news","events"].includes(section)&&["title","type"].includes(key)))type="languages";
      if(key==="domain_id")type="domain";
      if(key==="active")type="checkbox";
      if(key==="year"&&section!=="publications")type="number";
      if(["date","join_date"].includes(key))type="date";
      if(["file_link","link","lattes","material_link"].includes(key))type="url";
      if(choices[key])type="select";
      return {key,type,choices:choices[key]};
    });
    return {section,name:names.get(section),fields};
  });
}
const normalize=x=>String(x).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim().replace(/\s+/g," ");
const person=x=>String(x.lattes).split("/").at(-1);
function keys(section,r){
  const key=(...v)=>JSON.stringify(v.map(normalize));
  if(r.lattes)return ["lattes:"+person(r)];
  if(section==="news")return [key(r.title.pt)];
  if(section==="events")return [key(r.title.pt,Number(r.day),r.month.pt,r.time)];
  const url=new URL(r.link||r.file_link,"https://example.invalid/");
  url.hash="";
  return ["url:"+url.href,key(r.title,r.year,r.authors??r.researcher??r.date)];
}
function check(section,previous,rows,source){
  const seen=new Map();
  for(const [index,row] of rows.entries()){
    const changed=!same(previous[index],row);
    if(changed&&row.lattes){
      const other=section==="researchers"?source.ic.students:section==="ic.students"?source.researchers:[];
      if(other.some(p=>person(p)===person(row)))throw Error("TRANSFER_REQUIRED");
    }
    for(const k of keys(section,row)){
      if(seen.has(k)&&(changed||seen.get(k)))throw Error("DUPLICATE");
      seen.set(k,changed);
    }
  }
}
function build({path,previous,rows,additions,snapshot}){
  const root=bucket(path),allowed=sections(path);
  if(!Array.isArray(additions)||additions.length>20||(!allowed.length&&additions.length))throw Error("INVALID_SECTION");
  if(!allowed.length)return rows;
  const data=structuredClone(snapshot.data);data[root]=structuredClone(rows);
  const center=createCenter({data,assets:snapshot.assets});
  for(const item of additions){
    if(!item||Object.keys(item).length!==2||!allowed.includes(item.section)||!item.input)throw Error("INVALID_SECTION");
    center.append(item.section,item.input);
  }
  const value=center.snapshot()[root];
  for(const section of allowed){
    const at=x=>root==="ic"?x[section.slice(3)]:x;
    check(section,at(previous),at(value),snapshot.data);
  }
  return value;
}
function added(path,base,rows){
  return sections(path).flatMap(section=>{
    const at=x=>section.startsWith("ic.")?x[section.slice(3)]:x;
    return at(rows).slice(at(base).length).map(row=>({section,row}));
  });
}
function caption(path,base,rows){
  const entries=added(path,base,rows);
  if(!entries.length)return;
  const labels=entries.map(({row})=>row.name||row.title?.pt||row.title);
  return "Inclusões ("+labels.length+") · "+labels.join(" · ");
}
// Only read the same author's current, non-archived drafts. No cross-user lookup.
async function checkDrafts({path,base,rows,id,sha,lifecycle,drafts,bearer}){
  const entries=added(path,base,rows);
  if(!entries.length)return;
  const identities=(section,row)=>keys(section,row).map(k=>section+":"+k);
  const proposed=new Set(entries.flatMap(({section,row})=>identities(section,row)));
  const {drafts:all}=await lifecycle.catalog({bearer});
  for(const d of all){
    if(d.id===id||d.archived||d.stale||d.path!==path||d.baseSha!==sha)continue;
    const current=await drafts.load({bearer,id:d.id});
    if(current.status!=="found"||current.version!==d.version||current.contentDigest!==d.contentDigest)throw Error("STALE_DRAFT");
    for(const {section,row} of added(path,base,JSON.parse(current.content))){
      if(identities(section,row).some(key=>proposed.has(key)))throw Error("DUPLICATE");
    }
  }
}
module.exports={forms,build,sections,caption,checkDrafts};
