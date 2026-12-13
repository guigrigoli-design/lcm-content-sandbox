"use strict";
const assert=require("node:assert/strict");
const cases=require("../fixtures/catalog-inclusions.cjs");
const {forms}=require("../../tools/admin-center/central-inclusions-local.cjs");
const {assets}=require("../../tools/admin-center/fixtures.js");
const label=x=>x.name||x.title?.pt||x.title;
const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
const wait=(p,text)=>p.locator("#message").filter({hasText:text}).waitFor();
async function confirm(p,name,text){
  await p.check("#agree");p.once("dialog",d=>d.accept());await click(p,name);await wait(p,text);
}
async function fill(a,[path,,section,input]){
  const form=forms(path,assets).find(f=>f.section===section);
  await click(a,"Incluir "+form.name);
  const group=a.locator("#inclusions fieldset").last();
  await group.waitFor();
  assert.equal(await group.locator('[data-field="downloads"],[data-field="order"],[data-field="id"]').count(),0);
  if(section==="ic.students")assert.equal(await group.locator('[data-field="domain_id"]').count(),0);
  for(const [k,v] of Object.entries(input)){
    const locator=group.locator('[data-field="'+k+'"]');
    if(typeof v==="object"){
      for(const [lang,value] of Object.entries(v))await group.locator('[data-field="'+k+'"][data-language="'+lang+'"]').fill(value);
    }else if(typeof v==="boolean")await locator.setChecked(v);
    else if(await locator.evaluate(el=>el.tagName)==="SELECT")await locator.selectOption(String(v));
    else await locator.fill(String(v));
  }
}
module.exports=async function run(a,r){
  await a.click("#section");
  for(const [i,path] of [...new Set(cases.map(x=>x[0]))].entries()){
    console.log("INCLUSION_START",i);
    const batch=cases.filter(c=>c[0]===path),name=batch[0][1];
    await a.setViewportSize({width:[360,390,430,768,1280,1440,360,390][i],height:850});
    await click(a,i===0?"Novo rascunho de notícias":i===1?"Novo rascunho de eventos":name);
    for(const c of batch)await fill(a,c);
    assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(!i){
      const title=a.locator('#inclusions [data-field="title"][data-language="pt"]');
      await title.fill("Notícia fictícia de homologação");await click(a,"Salvar rascunho");
      await wait(a,"Registro duplicado");
      assert.equal(await a.locator('#inclusions [data-field="title"][data-language="en"]').inputValue(),batch[0][3].title.en);
      await title.fill(label(batch[0][3]));
    }
    await click(a,"Salvar rascunho");await wait(a,"Rascunho salvo · versão 1");
    if(!i){
      await click(a,"Novo rascunho de notícias");await fill(a,batch[0]);
      await click(a,"Salvar rascunho");await wait(a,"Registro duplicado");
      await click(a,"Voltar sem salvar");
    }
    const article=a.locator("#items article").filter({hasText:name+" · v1"}).filter({hasText:"Rascunho"}).first();
    await article.getByText("Conferir").click();
    for(const c of batch)await a.locator("#detail").filter({hasText:label(c[3])}).waitFor();
    await confirm(a,"Enviar para revisão","Em revisão");
    await r.click("#section");
    await r.locator("article").filter({hasText:name+" · v1"}).first().getByText("Conferir").click();
    for(const c of batch)await r.locator("#detail").filter({hasText:label(c[3])}).waitFor();
    await confirm(r,"Aprovar conteúdo conferido","Aprovada");
    console.log("INCLUSION_APPROVED",i);
  }
};
