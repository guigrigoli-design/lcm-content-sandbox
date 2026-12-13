"use strict";
const assert=require("node:assert/strict");
module.exports=async function admission(a,r,act){
  const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
  const name="Aluno sintético Beta";
  const item=(p,status)=>p.locator("#items article").filter({hasText:name}).filter({hasText:status});
  const fit=async p=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await a.click("#home");await a.click("#migrations");
  await click(a,"Migrar "+name);
  assert.equal(await a.inputValue("#domain"),"");
  assert.equal(await a.locator("#domain option").count(),4);
  const save=()=>click(a,"Salvar proposta de migração");
  await save();await a.locator("#domain:focus").waitFor();
  await a.selectOption("#domain","3");await save();await a.locator("#role-pt:focus").waitFor();
  const roles={pt:"Pesquisador",en:"Researcher",es:"Investigador"};
  for(const [lang,text] of Object.entries(roles))await a.fill("#role-"+lang,text);
  await save();await a.locator("#portrait:focus").waitFor();
  await a.selectOption("#portrait",{index:1});
  for(const width of [360,390,430,768,1280,1440]){
    await a.setViewportSize({width,height:850});await fit(a);
  }
  await save();
  await item(a,"Rascunho").getByText("Conferir").click();
  await a.locator("#detail").filter({hasText:"Ambiente Estratégico"}).waitFor();
  await act(a,"Enviar para revisão","Em revisão");
  await r.click("#migrations");
  await item(r,"Em revisão").getByText("Conferir").click();
  const source=r.locator('[data-section="students"]'),target=r.locator('[data-section="data_researchers.json"]');
  await target.waitFor();
  for(const x of [source,target]){
    assert((await x.textContent()).includes(name));
    assert((await x.textContent()).includes("0000000000000003"));
  }
  assert(!(await source.textContent()).includes("Domínio"));
  assert((await source.textContent()).includes("2026-04-19"));
  for(const text of [...Object.values(roles),"Ambiente Estratégico"])assert((await target.textContent()).includes(text));
  for(const expected of ["de 2 para 1","de 2 para 3"])assert((await r.textContent("#detail")).includes(expected));
  for(const width of [360,390,430,768,1280,1440]){
    await r.setViewportSize({width,height:850});await fit(r);
    const left=await source.boundingBox(),right=await target.boundingBox();
    assert(width<768?right.y>left.y+left.height:right.x>left.x+left.width);
  }
  await act(r,"Devolver para ajustes","Devolvida para ajustes");
  await a.click("#refresh");await item(a,"Devolvida").getByText("Editar versão").click();
  assert.equal(await a.inputValue("#domain"),"3");
  await a.selectOption("#domain","1");await save();
  await item(a,"Rascunho").getByText("Conferir").click();
  await act(a,"Enviar para revisão","Em revisão");
  await r.click("#refresh");await item(r,"Em revisão").getByText("Conferir").click();
  await target.filter({hasText:"Ciência, Tecnologia e Inovação"}).waitFor();
  await act(r,"Aprovar conteúdo conferido","Aprovada");
  console.log("ADMISSION_REVIEW_OK: required domain, dual preview, return, revision, approval");
  return async p=>{
    await p.click("#migrations");
    await item(p,"Aprovada").filter({hasText:"v2"}).waitFor();
    assert.equal(await p.getByText("Migrar "+name,{exact:true}).count(),0);
    await item(p,"Devolvida").getByText("Conferir").click();
    await p.locator("#detail").filter({hasText:"Ambiente Estratégico"}).waitFor();
    assert.equal(await p.locator("#agree").count(),0);
    await p.click("#refresh");
    await item(p,"Aprovada").getByText("Conferir").click();
    await p.locator("#detail").filter({hasText:"Ciência, Tecnologia e Inovação"}).waitFor();
    assert((await p.textContent("#detail")).includes("2026-04-19"));
    assert.equal(await p.locator("#agree").count(),0);
    await p.click("#history");
    await item(p,"Aprovada").filter({hasText:"v2"}).waitFor();
    assert.equal(await item(p,"Devolvida").filter({hasText:"v1"}).count(),1);
    console.log("ADMISSION_RECOVERY_OK: both decisions and original IC evidence after restart");
  };
};
