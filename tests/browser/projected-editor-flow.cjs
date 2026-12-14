"use strict";
const assert=require("node:assert/strict");
module.exports=function projected({open,click,act}){
  const beta="Aluno sintético Beta",alpha="Aluno sintético Álfa";
  const role=p=>p.locator('[data-field="role"][data-language="pt"]');
  const group=(p,name)=>p.locator('#detail fieldset[data-section="data_researchers.json"]').filter({hasText:name});
  const count=async(p,step)=>{
    await p.click("#home");
    const totals=p.locator("#people-counts");
    await totals.filter({hasText:"Alunos de iniciação científica · "+(2-step)+" | Pesquisadores · "+(2+step)}).waitFor();
    const domains=await p.locator("#projection li").allTextContents();
    assert.deepEqual(domains.map(s=>Number(s.split(" · ").pop())),[step?2:1,step===2?2:1,0]);
    assert((await p.textContent("#projection")).includes("Migrações reconciliadas · "+step));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const edit=async(p,name)=>{await p.click("#section");await click(p,name);};
  async function before(){
    const a=await open("author",360);
    await count(a,0);
    await edit(a,"Iniciação científica");
    const bios=a.locator('[data-section="students"] [data-field="bio"]');
    await bios.first().fill("Rascunho da revisão anterior.");
    await bios.nth(1).fill("Do not copy this sentence.");
    await bios.nth(3).fill("Biografia do aluno já migrado.");
    await click(a,"Salvar rascunho");
    await a.locator("#message").filter({hasText:"Rascunho salvo"}).waitFor();
    await click(a,"Pesquisadores");
    await role(a).first().fill("Edição ainda aberta");
    return a;
  }
  async function middle(a){
    await click(a,"Salvar rascunho");
    await a.locator("#message").filter({hasText:"A base mudou"}).waitFor();
    assert.equal(await role(a).first().inputValue(),"Edição ainda aberta");
    assert(await a.getByText("Salvar rascunho",{exact:true}).isDisabled());
    await count(a,1);
    await a.click("#history");
    const stale=a.locator("article").filter({hasText:"Iniciação científica · v1"}).filter({hasText:"Base desatualizada"});
    await stale.first().waitFor();assert.equal(await stale.locator("button").count(),0);
    await a.locator("article").filter({hasText:"Aluno Delta"}).filter({hasText:"Aprovada"}).first().waitFor();
    await a.click("#section");
    await stale.first().getByText("Consultar versão anterior").click();
    await a.locator("#detail").filter({hasText:"Rascunho da revisão anterior."}).waitFor();
    assert.equal(await a.locator("#detail input,#detail select,#detail textarea").count(),0);
    await a.click("#section");
    await stale.first().getByText("Comparar e recuperar").click();
    const choices=a.locator('[data-recovery="compatible"]');
    await choices.first().waitFor();
    assert.equal(await choices.count(),2);
    const moved=a.locator('[data-recovery="linked"]').filter({hasText:beta});
    assert.equal(await moved.count(),1);assert.equal(await moved.locator("input,select").count(),0);
    const save=a.locator("#createRecovered");assert(await save.isDisabled());
    for(const width of [360,390,430,768,1280,1440]){
      await a.setViewportSize({width,height:850});
      assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await choices.filter({hasText:"Rascunho da revisão anterior."}).locator("input").check();
    a.once("dialog",dialog=>dialog.accept());await save.click();
    await a.locator("#message").filter({hasText:"Novo rascunho criado"}).waitFor();
    assert(await stale.count()>=1);
    const fresh=a.locator("article").filter({hasText:"Iniciação científica · v1"}).filter({has:a.getByText("Editar versão")});
    await fresh.getByText("Conferir").click();
    await a.locator("#detail").filter({hasText:"Rascunho da revisão anterior."}).waitFor();
    const text=await a.textContent("#detail");
    assert(!text.includes("Do not copy")&&!text.includes(beta)&&text.includes(alpha));
    await act(a,"Enviar para revisão","Em revisão");
    const reviewer=await open("reviewer",390);await reviewer.click("#section");
    await reviewer.locator("article").filter({hasText:"Iniciação científica · v1"}).getByText("Conferir").click();
    await reviewer.locator("#detail").filter({hasText:"Rascunho da revisão anterior."}).waitFor();
    await act(reviewer,"Aprovar conteúdo conferido","Aprovada");
    console.log("RECOVERY_EDITOR_OK: selective recovery, migrated student excluded, new submission approved");
    await edit(a,"Iniciação científica");
    const students=a.locator('#detail fieldset[data-section="students"]');
    await students.first().waitFor();assert.equal(await students.count(),1);
    assert((await students.textContent()).includes(alpha));
    assert.equal(await students.locator('[data-field="domain_id"]').count(),0);
    await edit(a,"Pesquisadores");
    assert.equal(await group(a,beta).locator('[data-field="domain_id"]').inputValue(),"1");
    assert.equal(await group(a,alpha).count(),0);
    await role(group(a,beta)).fill("Pesquisador na etapa intermediária");
    await click(a,"Salvar rascunho");
    await a.locator("#message").filter({hasText:"Rascunho salvo"}).waitFor();
    console.log("PROJECTION_LIVE_OK: stale save refused, text retained, original history and first projected pair");
  }
  async function final(a){
    await count(a,2);
    await edit(a,"Iniciação científica");
    await a.locator("#detail").filter({hasText:"Os alunos permanecem sem domínio"}).waitFor();
    assert.equal(await a.locator('#detail fieldset[data-section="students"]').count(),0);
    await edit(a,"Pesquisadores");
    for(const [name,id] of [[beta,"1"],[alpha,"2"]]){
      const node=group(a,name);
      assert.equal(await node.locator('[data-field="domain_id"]').inputValue(),id);
      assert.equal(await role(node).inputValue(),"Pesquisador");
    }
    assert.equal(await a.locator('fieldset[data-section="data_researchers.json"]').count(),4);
    await role(group(a,alpha)).fill("Pesquisador associado");
    await click(a,"Salvar rascunho");
    await a.locator("#message").filter({hasText:"Rascunho salvo"}).waitFor();
    const items=a.locator("article").filter({hasText:"Pesquisadores · v1"});
    assert(await items.filter({hasText:"Base desatualizada"}).count()>=1);
    await items.filter({hasText:"Rascunho"}).filter({has:a.getByText("Editar versão")}).first().getByText("Conferir").click();
    await a.locator("#detail").filter({hasText:"Pesquisador associado"}).waitFor();
    await act(a,"Enviar para revisão","Em revisão");
    const r=await open("reviewer",390);
    assert.equal(await r.locator("#projection").count(),0);
    await r.click("#section");
    const pending=r.locator("article").filter({hasText:"Pesquisadores · v1"});
    await pending.getByText("Conferir").click();
    await group(r,alpha).filter({hasText:"Pesquisador associado"}).waitFor();
    assert((await group(r,alpha).textContent()).includes("Preparo e Emprego"));
    assert((await group(r,beta).textContent()).includes("Ciência, Tecnologia e Inovação"));
    await act(r,"Aprovar conteúdo conferido","Aprovada");
    await a.click("#history");
    await a.locator("article").filter({hasText:"Migração simulada e reconciliada"}).first().waitFor();
    assert.equal(await a.locator("article").filter({hasText:"Migração simulada e reconciliada"}).count(),2);
    console.log("PROJECTION_EDITOR_OK: final counts, domains, edit and independent review");
  }
  return {before,middle,final,count};
};
