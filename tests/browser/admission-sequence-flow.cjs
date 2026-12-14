"use strict";
const assert=require("node:assert/strict");
module.exports=async function sequence({open,stop,boot,request,act,click,digest}){
  const name="Aluno sintético Álfa";
  const card=(p,status)=>p.locator("#items article").filter({hasText:name}).filter({hasText:status});
  const original=await request({action:"report"});
  assert.equal(original.students,2);
  async function approve(a,rebased){
    await a.click("#migrations");
    if(!rebased){
      await card(a,"Devolvida").getByText("Editar versão").first().click();
      await a.selectOption("#domain","3");
    }else{
      await click(a,"Revalidar "+name);
      await a.locator("#detail").filter({hasText:"A aprovação anterior não se aplica"}).waitFor();
      assert.equal(await a.inputValue("#domain"),"3");
      assert.equal(await a.inputValue("#role-en"),"Researcher");
      await a.selectOption("#domain","2");
    }
    await click(a,"Salvar proposta de migração");
    await a.locator("#message").filter({hasText:"Rascunho de migração salvo"}).waitFor();
    await card(a,"Rascunho").filter({hasText:rebased?"v1":"v2"}).first().getByText("Conferir").click();
    await a.locator("#detail").filter({hasText:rebased?"Preparo e Emprego":"Ambiente Estratégico"}).waitFor();
    if(rebased){
      for(const text of ["de 1 para 0","de 3 para 4"])assert((await a.textContent("#detail")).includes(text));
      const e=await open("executor");
      assert.equal(await e.locator("#cards strong").first().textContent(),"0");
    }
    await act(a,"Enviar para revisão","Em revisão");
    const r=await open("reviewer",390);
    await r.click("#migrations");
    await card(r,"Em revisão").getByText("Conferir").click();
    await r.locator("#detail").filter({hasText:rebased?"Preparo e Emprego":"Ambiente Estratégico"}).waitFor();
    await act(r,"Aprovar conteúdo conferido","Aprovada");
  }
  await approve(await open("author",390),false);
  console.log("SEQUENCE_PENDING_OK: second student approved against original pair");
  const editor=require("./projected-editor-flow.cjs")({open,click,act});
  const watch=await editor.before();
  const first=await request({action:"advance",digest});
  await editor.middle(watch);
  const middle=await request({action:"report"});
  assert.equal(middle.revision,first.revision);
  assert.equal(middle.count,1);assert.equal(middle.students,1);
  assert.deepEqual(middle.researchers,[...original.researchers,["Aluno sintético Beta",1]]);
  await assert.rejects(request({action:"migration"}),/CENTRAL_PG_WORKER_FAILED/);
  await approve(await open("author",360),true);
  console.log("SEQUENCE_REVIEW_OK: fresh proposal, old permission blocked, new review");
  const second=await request({action:"migration"});
  assert.notEqual(second.digest,digest);
  const e=await open("executor",1280);
  await e.click("#section");await click(e,"Conferir");
  await e.locator("#detail").filter({hasText:"Preparo e Emprego"}).waitFor();
  await act(e,"Simular alterações","Simulação concluída");
  await assert.rejects(request({action:"advance",digest:second.digest}),/CENTRAL_PG_WORKER_FAILED/);
  const r=await open("reconciler",390);
  await r.click("#section");await click(r,"Conferir");
  await act(r,"Confirmar os dois resultados","Reconciliação registrada");
  const live=await open("author",430);
  const last=await request({action:"advance",digest:second.digest});
  await editor.count(live,2);
  await stop();await boot();
  const result=await request({action:"report"});
  assert.equal(result.revision,last.revision);assert.notEqual(result.revision,first.revision);
  assert.equal(result.count,2);assert.equal(result.students,0);
  assert.deepEqual(result.researchers,[...middle.researchers,[name,2]]);
  const author=await open("author",390);await author.click("#history");
  const past=author.locator("#items article").filter({hasText:"Migração simulada e reconciliada"});
  await past.first().waitFor();
  assert.equal(await past.count(),2);
  assert.equal(await past.locator("button").count(),0);
  await editor.final(author);
  await require("./integrated-audit-flow.cjs").recovery({open,act,click,stop,boot,request,expected:result});
  console.log("SEQUENCE_OK: two reconciled revisions, zero students, four researchers, original entries preserved");
};
