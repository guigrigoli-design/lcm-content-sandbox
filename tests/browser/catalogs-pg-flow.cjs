"use strict";
const assert=require("node:assert/strict");
module.exports=async function catalogs(a,r,e){
  const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
  const wait=(p,text)=>p.locator("#message").filter({hasText:text}).waitFor();
  const confirm=async(p,name,text)=>{
    await p.check("#agree");p.once("dialog",d=>d.accept());await click(p,name);await wait(p,text);
  };
  const categories=[
    ["Apresentação institucional","intro","Apresentação do laboratório de teste.\n\nSegundo parágrafo."],
    ["Domínios de pesquisa","description","Descrição revisada do domínio de teste."],
    ["Pesquisadores","role","Pesquisador de teste"],
    ["Coordenadores","bio","Biografia de coordenação revisada."],
    ["Pesquisadores eméritos","bio","Biografia de emérito revisada."],
    ["Publicações científicas","title","Artigo de homologação revisado"],
    ["Teses e dissertações","title","Tese de homologação revisada"],
    ["Iniciação científica","bio","Orientação científica revisada."]
  ];
  await a.click("#section");
  for(const [index,[name,key,value]] of categories.entries()){
    console.log("CATALOG_PG_START",index);
    await a.setViewportSize({width:[360,390,430,768,1280,1440,360,390][index],height:830});
    await click(a,name);
    const field=a.locator('#detail [data-field="'+key+'"]').first();
    await field.waitFor();
    assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await a.locator('[data-field="downloads"],[data-field="id"],[data-field="order"]').count(),0);
    if(index===1){
      assert.equal(await a.locator("#detail fieldset").count(),3);
      assert.equal(await a.locator('#detail [data-field="title"]').count(),0);
    }
    if(index===2||index===5){
      const domain=a.locator('#detail [data-field="domain_id"]').first();
      assert.equal(await domain.locator("option").count(),3);await domain.selectOption("3");
    }
    if(index===7){
      assert.equal(await a.locator('#detail [data-field="domain_id"]').count(),0);
      await a.locator('[data-section="docs"] [data-field="title"]').first().fill("Edital de teste revisado");
      await a.locator('[data-section="students"] [data-field="bio"]').first().fill("Aluno em iniciação científica.");
    }
    await field.fill(value);await click(a,"Salvar rascunho");await wait(a,"Rascunho salvo");
    const draft=a.locator("#items article").filter({hasText:name+" · v"}).filter({hasText:"Rascunho"}).first();
    await draft.getByText("Conferir").click();
    await a.locator("#detail").filter({hasText:value.split("\n")[0]}).waitFor();
    await confirm(a,"Enviar para revisão","Em revisão");
    await r.click("#section");
    const entry=r.locator("#items article").filter({hasText:name+" · v"}).first();
    await entry.getByText("Conferir").click();
    await r.locator("#detail").filter({hasText:value.split("\n")[0]}).waitFor();
    if(index===2||index===5)assert((await r.locator("#detail").textContent()).includes("Ambiente Estratégico"));
    if(index===7){
      const text=await r.locator("#detail").textContent();
      assert(text.includes("Edital de teste revisado")&&text.includes("Aluno em iniciação científica."));
    }
    await confirm(r,"Aprovar conteúdo conferido","Aprovada");
    await a.click("#refresh");
    await a.locator("#items article").filter({hasText:name+" · v"}).filter({hasText:"Aprovada"}).first().waitFor();
    console.log("CATALOG_PG_APPROVED",index);
  }
  await a.click("#history");
  for(const [name] of categories)await a.locator("#items article").filter({hasText:name+" · v"}).filter({hasText:"Aprovada"}).first().waitFor();
  await e.click("#refresh");await e.locator("#cards strong").first().filter({hasText:/^0$/}).waitFor();
  console.log("CATALOGS_PG_OK: eight new catalog types, three domains, independent IC, no execution");
  return categories.map(([name])=>name);
};
