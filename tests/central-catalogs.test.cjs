"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {catalogs,allowed,validEdit}=require("../tools/content-review/editorial-catalogs.cjs");
const {createEditorial}=require("../tools/admin-center/central-editorial-local.cjs");
const {data}=require("../tools/admin-center/fixtures.js");
const {panel}=require("./fixtures/governance-panel.cjs");
const {createConsole}=require("../tools/admin-center/governance-console-local.cjs");
const copy=structuredClone;
for(const [path,[key,category]] of Object.entries(catalogs)){
  test("review only and faithful field types for "+key,async()=>{
    assert(allowed(path,"approve"));
    assert(!allowed(path,"simulate"));assert(!allowed(path,"reconcile"));
    let saved;
    const editor=createEditorial({mode:"local-test",bearer:"author",baseline:()=>data[key],readHead:()=>"a".repeat(40),
      drafts:{save:async request=>{saved=request;return {status:"saved",version:1};}}});
    const {rows,challenge,category:name}=await editor({action:"edit",path});
    assert.equal(name,category);
    if(key==="intro")rows.pt="Apresentação revisada.<br>Nova linha.";
    else if(key==="ic")rows.students[0].bio.pt="Biografia atualizada.";
    else if(key==="domains_info")rows[0].description.es="Nueva descripción.";
    else if(["researchers","publications"].includes(key))rows[0].domain_id=3;
    else if(key==="theses")rows[1].title="Dissertação revisada";
    else rows[0].bio.en="Updated biography.";
    assert.notDeepEqual(rows,data[key]);
    await editor({action:"save",rows,challenge});
    assert.equal(saved.path,path);assert.deepEqual(JSON.parse(saved.content),rows);
    await assert.rejects(editor({action:"save",rows,challenge}));
  });
}
for(const [path,mutate] of [
  ["data_domains.json",v=>v.pop()],
  ["data_domains.json",v=>v[0].title.pt="Outra área"],
  ["data_researchers.json",v=>v[0].domain_id=4],
  ["data_publications.json",v=>v[0].domain_id=0],
  ["data_publications.json",v=>v[0].downloads++],
  ["data_coordinators.json",v=>v[0].order++],
  ["data_theses.json",v=>v[1].downloads++],
  ["data_emeriti.json",v=>delete v[0].bio.es],
  ["data_ic.json",v=>v.students[0].domain_id=1],
  ["data_ic.json",v=>v.students.pop()],
  ["data_intro.json",v=>v.en="<strong>Markup</strong>"]
])test("deny "+path+" "+mutate.toString(),()=>{
  const base=data[catalogs[path][0]],v=copy(base);mutate(v);
  assert.equal(validEdit(path,base,v),false);
});
test("management accepts institutional review only and disallows self-assignment",async t=>{
  const {config,f}=await panel(t);
  const send=createConsole(config),{people}=await send({action:"list"});
  const req={action:"appoint",person:people[0].ticket,role:"approve",path:"data_ic.json",starts:null,ends:Date.now()+300000};
  for(const role of ["simulate","reconcile"]){
    await assert.rejects(send({...req,role}));
    await assert.rejects(f.sim.governance.appoint({bearer:"manager",subjectId:f.actors.executor.userId,role,
      path:req.path,starts:Date.now(),ends:req.ends}));
  }
  await assert.rejects(f.sim.governance.appoint({bearer:"manager",subjectId:f.actors.manager.userId,role:"approve",
    path:req.path,starts:Date.now(),ends:req.ends}));
  const {challenge}=await send(req),result=await send({action:"confirm",challenge,agree:true});
  assert.equal(result.items[0].path,req.path);
});
