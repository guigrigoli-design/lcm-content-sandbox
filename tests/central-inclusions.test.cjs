"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {build,forms}=require("../tools/admin-center/central-inclusions-local.cjs");
const {createEditorial}=require("../tools/admin-center/central-editorial-local.cjs");
const {validEdit}=require("../tools/content-review/editorial-catalogs.cjs");
const snapshot={...require("../tools/admin-center/fixtures.js"),sha:"b".repeat(40)};
const cases=require("./fixtures/catalog-inclusions.cjs");
function apply([path,,section,input],extra=[]){
  const previous=snapshot.data[section.split(".")[0]];
  return build({path,previous,rows:structuredClone(previous),additions:[{section,input},...extra],snapshot});
}
for(const c of cases){
  const [path,,section,input]=c,label=input.name||input.title?.pt||input.title;
  test("append "+label+" preserving existing data",()=>{
    const [root,part]=section.split("."),base=snapshot.data[root],next=apply(c);
    const rows=part?next[part]:next,before=part?base[part]:base;
    assert.deepEqual(rows.slice(0,-1),before);
    if(part)for(const k of Object.keys(base))if(k!==part)assert.deepEqual(next[k],base[k]);
    const generated=section==="events"?{id:2}:section==="coordinators"?{order:4}:
      ["theses","publications"].includes(section)?{downloads:0}:{};
    assert.deepEqual(rows.at(-1),{...input,...generated});
    const fields=forms(path,snapshot.assets).find(f=>f.section===section).fields;
    assert.deepEqual(fields.map(f=>f.key).sort(),Object.keys(input).sort());
  });
  test("duplicate, missing and unexpected fields refused for "+label,()=>{
    assert.throws(()=>apply(c,[{section,input}]),/DUPLICATE/);
    const partial={...input};delete partial[Object.keys(input)[0]];
    for(const invalid of [partial,{...input,order:999}])assert.throws(()=>apply([path,null,section,invalid]));
  });
}
test("prevent domain creation, different category and client order or counters",()=>{
  assert.deepEqual(forms("data_domains.json",snapshot.assets),[]);
  assert.deepEqual(forms("data_intro.json",snapshot.assets),[]);
  for(const [i,key] of [[1,"id"],[3,"order"],[5,"downloads"],[6,"downloads"],[10,"domain_id"]]){
    const c=structuredClone(cases[i]);c[3][key]=2;assert.throws(()=>apply(c));
  }
  assert.throws(()=>apply(cases[0],[{section:"researchers",input:cases[2][3]}]));
  assert(!validEdit("data_events.json",snapshot.data.events,apply(cases[1])));
});
test("validate references, Lattes, dates, domains and IC separation",()=>{
  for(const [index,patch] of [[0,{image:"unknown.png"}],[1,{material_link:"http://example.invalid"}],[2,{domain_id:4}],
    [2,{lattes:snapshot.data.ic.students[0].lattes}],[3,{lattes:"https://example.invalid/1"}],[4,{photo:"missing.png"}],
    [5,{link:"javascript:void(0)"}],[6,{file_link:"file:///tmp"}],[8,{lattes:"https://lattes.cnpq.br/1"}],
    [9,{date:"2026-02-29"}],[10,{join_date:"2026-04-31"}]]){
    const c=structuredClone(cases[index]);Object.assign(c[3],patch);assert.throws(()=>apply(c));
  }
});
test("pre-write duplicate refusal permits correction but never challenge reuse",async()=>{
  let saves=0;
  const send=createEditorial({mode:"local-test",bearer:"author",readHead:()=>snapshot.sha,
    baseline:()=>snapshot.data.news,readSnapshot:()=>snapshot,lifecycle:{catalog:async()=>({drafts:[]})},
    drafts:{save:async r=>{saves++;assert.deepEqual(JSON.parse(r.content),apply(cases[0]));return {status:"saved",version:1};}}});
  const {challenge,rows}=await send({action:"edit",path:"data_news.json"});
  const cmd={action:"save",challenge,rows,additions:[{section:"news",input:structuredClone(cases[0][3])}]};
  cmd.additions[0].input.title.pt="  NOTICIA  FICTICIA DE HOMOLOGACAO ";
  const rejected=await send(cmd);assert.equal(rejected.reason,"DUPLICATE");assert.equal(saves,0);
  assert.notEqual(rejected.challenge,challenge);
  cmd.additions[0].input=cases[0][3];cmd.challenge=rejected.challenge;
  assert.equal((await send(cmd)).status,"saved");
  await assert.rejects(send(cmd));assert.equal(saves,1);
});
test("another active draft blocks repeated additions without blocking its own next version",async()=>{
  const {checkDrafts,caption}=require("../tools/admin-center/central-inclusions-local.cjs");
  const path="data_news.json",rows=apply(cases[0]),base=snapshot.data.news;
  const d={id:"a",version:1,contentDigest:"x",baseSha:snapshot.sha,path};
  const opts={path,rows,base,sha:snapshot.sha,bearer:"author",
    lifecycle:{catalog:async()=>({drafts:[d]})},drafts:{load:async()=>({...d,status:"found",content:JSON.stringify(rows)})}};
  assert.match(caption(path,base,rows),/Oficina de pesquisa/);
  await assert.rejects(checkDrafts(opts),/DUPLICATE/);
  await checkDrafts({...opts,id:d.id});d.archived=true;await checkDrafts(opts);
});
