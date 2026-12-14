"use strict";
const assert=require("node:assert/strict"),{fork}=require("node:child_process"),{once}=require("node:events");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{randomUUID}=require("node:crypto");
module.exports=async function centralPg(browser,verifyOriginal){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"central-pg-"));
  const identities=Object.fromEntries(["manager","executor","reconciler"].map(k=>[k,randomUUID()]));
  let proc,server,restarts=0;
  const contexts=[],errors=[];
  async function request(msg){
    const reply=once(proc,"message",{signal:AbortSignal.timeout(15000)});
    proc.send(msg);const [r]=await reply;
    if(r.failed)throw Error("CENTRAL_PG_WORKER_FAILED");
    return r;
  }
  async function boot(first=false){
    proc=fork(require.resolve("../integration/central-pg-worker.cjs"),[],{stdio:["ignore","ignore","inherit","ipc"]});
    server=await request({action:"start",dir,identities,first});
    if(!first)restarts++;
  }
  async function stop(){
    while(contexts.length)await contexts.pop().close();
    if(proc&&proc.exitCode===null&&proc.signalCode===null){
      const done=once(proc,"exit",{signal:AbortSignal.timeout(10000)});
      proc.send({action:"stop"});
      try{const [code]=await done;assert.equal(code,0);}finally{if(proc.exitCode===null)proc.kill();}
    }
  }
  async function open(role,width=1280){
    const ctx=await browser.newContext({viewport:{width,height:850}});contexts.push(ctx);
    await ctx.route("**/*",r=>{
      if(r.request().url().startsWith(server.origin+"/"))return r.continue();
      errors.push("external");return r.abort();
    });
    const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on("pageerror",()=>errors.push("page"));
    await p.goto(server.origin);
    await p.fill("#key",server.keys[role]);await p.press("#key","Enter");await p.waitForSelector("#section");
    return p;
  }
  const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
  const field=(p,lang)=>p.locator('[data-field="title"][data-language="'+lang+'"]').first();
  const wait=(p,text)=>p.locator("#message").filter({hasText:text}).waitFor();
  const act=async(p,name,text)=>{
    await p.check("#agree");p.once("dialog",d=>d.accept());await click(p,name);await wait(p,text);
  };
  try{
    await boot(true);
    let a=await open("author",360);
    await a.click("#section");
    await a.locator("#items").filter({hasText:"Synthetic review UI news"}).waitFor();
    await click(a,"Novo rascunho de notícias");
    const titles={pt:"Encontro de pesquisa",en:"Research meeting",es:"Encuentro de investigación"};
    for(const [lang,title] of Object.entries(titles))await field(a,lang).fill(title);
    assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click(a,"Salvar rascunho");await wait(a,"versão 1");
    console.log("CENTRAL_PG_DRAFT_OK");
    await stop();await boot();
    a=await open("author");await a.click("#section");
    const drafts=a.locator("#items article").filter({hasText:"Notícias"}).filter({hasText:"Rascunho"});
    await drafts.first().getByText("Editar versão").click();
    for(const [lang,title] of Object.entries(titles))assert.equal(await field(a,lang).inputValue(),title);
    await field(a,"pt").fill("Encontro de pesquisa atualizado");
    await click(a,"Salvar rascunho");await wait(a,"versão 2");
    const r=await open("reviewer",390);
    await drafts.filter({hasText:"v2"}).first().getByText("Conferir").click();
    await act(a,"Enviar para revisão","Em revisão");
    await r.click("#refresh");await r.locator("#cards strong").first().filter({hasText:/^1$/}).waitFor();
    await r.click("#section");await click(r,"Conferir");
    await r.locator("#detail").filter({hasText:titles.es}).waitFor();
    await act(r,"Aprovar conteúdo conferido","Aprovada");
    console.log("CENTRAL_PG_DECISION_OK");
    await stop();await boot();
    a=await open("author");
    await a.click("#history");
    await a.locator("article").filter({hasText:"Encontro de pesquisa atualizado"}).filter({hasText:"Aprovada"}).waitFor();
    const id=await verifyOriginal();
    const e=await open("executor");
    const count=e.locator("#cards strong").first();
    assert.equal(await count.textContent(),"0");
    await request({action:"grant",id});
    await e.click("#refresh");await count.filter({hasText:/^1$/}).waitFor();
    await e.click("#section");await click(e,"Conferir");
    await e.locator("#detail").filter({hasText:titles.en}).waitFor();
    await act(e,"Simular alterações","Simulação concluída");
    await e.click("#history");await e.locator("#items").filter({hasText:"Etapas registradas · 10"}).waitFor();
    await a.click("#section");await click(a,"Novo rascunho de eventos");
    for(const [lang,title] of Object.entries(titles))await field(a,lang).fill(title+" 2027");
    await a.locator('[data-field="time"]').first().fill("11:30");
    await click(a,"Salvar rascunho");await wait(a,"versão 1");
    await a.locator("article").filter({hasText:"Eventos"}).filter({hasText:"Rascunho"}).first().getByText("Conferir").click();
    await act(a,"Enviar para revisão","Em revisão");
    const reviewer=await open("reviewer",430);
    await reviewer.click("#section");await click(reviewer,"Conferir");
    await reviewer.locator("#detail").filter({hasText:"11:30"}).waitFor();
    await act(reviewer,"Devolver para ajustes","Devolvida para ajustes");
    await a.click("#refresh");
    const returned=a.locator("article").filter({hasText:"Devolvida para ajustes"}).filter({hasText:"2027"});
    await returned.getByText("Editar versão").click();
    assert.equal(await field(a,"es").inputValue(),titles.es+" 2027");
    await a.locator('[data-field="time"]').first().fill("12:00");
    await click(a,"Salvar rascunho");await wait(a,"versão 2");
    assert.equal(await returned.count(),1);
    assert.equal(await returned.locator("button").count(),1);
    await a.click("#history");
    await a.locator("article").filter({hasText:"Devolvida para ajustes"}).filter({hasText:"2027"}).waitFor();
    await e.click("#home");await count.filter({hasText:/^0$/}).waitFor();
    const names=await require("./catalogs-pg-flow.cjs")(a,reviewer,e);
    await stop();await boot();
    a=await open("author",390);
    await a.click("#history");
    for(const name of names){
      await a.locator("article").filter({hasText:name+" · v"}).filter({hasText:"Aprovada"}).first().waitFor();
    }
    await require("./integrated-audit-flow.cjs").event({open,act,request});
    const manager=await open("manager",1280);
    await manager.click("#section");
    await manager.selectOption("#role","approve");
    assert.equal(await manager.locator("#path option").count(),11);
    for(const role of ["simulate","reconcile"]){
      await manager.selectOption("#role",role);
      assert.equal(await manager.locator("#path option").count(),3);
    }
    await require("./inclusions-pg-flow.cjs")(a,await open("reviewer",1280));
    await stop();await boot();
    a=await open("author");await a.click("#section");
    await a.locator("#items article").filter({hasText:"Iniciação científica · v1"}).filter({hasText:"Aprovada"}).first().getByText("Conferir").click();
    await a.locator("#detail").filter({hasText:"Aluno Delta"}).waitFor();
    const student=a.locator('#detail fieldset[data-section="students"]').filter({hasText:"Aluno Delta"});
    assert(!(await student.textContent()).includes("Domínio"));
    await a.click("#history");
    await a.locator("#title").filter({hasText:"Histórico administrativo"}).waitFor();
    for(const [,,section,input] of require("../fixtures/catalog-inclusions.cjs")){
      const name=input.name||input.title?.pt||input.title;
      const approved=a.locator("#items article").filter({hasText:"Aprovada"}).filter({hasText:name});
      assert.equal(await approved.count(),1,section);
    }
    console.log("INCLUSION_RECOVERY_OK: eleven additions, eight submissions, IC student without domain");
    console.log("CATALOGS_RECOVERED: all eight decisions after application restart, reviewer-only scope");
    console.log("CENTRAL_PG_RETURN_OK: event returned, corrected draft v2, preserved prior decision");
    const verifyAdmission=await require("./admission-central-flow.cjs")(a,await open("reviewer",390),act);
    await stop();await boot();
    await verifyAdmission(await open("author",360));
    const executor=await open("executor");
    assert.equal(await executor.locator("#migrations").count(),0);
    assert.equal(await executor.locator("#cards strong").first().textContent(),"0");
    const {digest}=await request({action:"migration"});
    await executor.click("#refresh");await executor.locator("#cards strong").first().filter({hasText:/^1$/}).waitFor();
    await executor.click("#section");await click(executor,"Conferir");
    await executor.locator("#detail").filter({hasText:"Ciência, Tecnologia e Inovação"}).waitFor();
    await act(executor,"Simular alterações","Simulação concluída");
    await executor.click("#history");
    await executor.locator("#items").filter({hasText:"Catálogos simulados · 2 de 2"}).waitFor();
    await stop();await boot();
    await request({action:"migration",digest});
    const auditor=await open("reconciler",390);
    await auditor.click("#section");await click(auditor,"Conferir");
    await auditor.locator("#detail").filter({hasText:"2 de 2"}).waitFor();
    await act(auditor,"Confirmar os dois resultados","Reconciliação registrada");
    await stop();await boot();
    await request({action:"migration",digest});
    const observer=await open("reconciler",768);
    await observer.click("#history");
    await observer.locator("#items").filter({hasText:"Dois resultados conferidos"}).waitFor();
    const again=await open("executor",360);
    assert.equal(await again.locator("#cards strong").first().textContent(),"0");
    await again.click("#history");
    await again.locator("#items").filter({hasText:"Simulação concluída"}).waitFor();
    console.log("ADMISSION_PAIR_OK: approved v2, explicit authorization, two receipts, independent reconciliation, two restarts");
    await require("./admission-sequence-flow.cjs")({open,stop,boot,request,act,click,digest});
    assert.deepEqual(errors,[]);
    console.log("CENTRAL_PG_OK: shared editor, three languages, version 2, decision, independent grant, simulation, restarts",restarts);
  }finally{try{await stop();}finally{fs.rmSync(dir,{recursive:true,force:true});}}
};
