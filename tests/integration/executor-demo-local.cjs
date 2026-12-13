"use strict";
// Interactive local demonstration with synthetic records only. No connection to PostgreSQL.
const {setup}=require("../fixtures/executor-proposal.cjs");
const {serveExecutor}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo() {
  const cleanup=[];
  const close=async()=>{while(cleanup.length)await cleanup.pop()();};
  try {
    const f=setup({after:fn=>cleanup.push(fn)},"news",true);
    const plan=await f.preview();
    await f.appoint(f.sim,plan.path);
    await f.sim.governance.confirmApproval({id:f.id,bearer:"reviewer",digest:plan.digest});
    f.permission=plan;
    const before=JSON.parse(f.q.payload.content);
    before[0].title={pt:"Seminário de pesquisa",en:"Research seminar",es:"Seminario de investigación"};
    before[0].desc.pt="Inscrições até 12 de maio. Atividade fictícia para teste da central.";
    const server=await serveExecutor({mode:"local-test",sim:f.sim,bearer:"executor",assigned:[f.id],
      baseline:(file,sha)=>file===plan.path && sha===f.head?before:null,
      labels:id=>id===f.actors.author.userId?"Autor de teste":id===f.actors.reviewer.userId?"Revisor de teste":"Identidade restrita"});
    cleanup.push(server.close);
    return {origin:server.origin,key:server.key,close};
  } catch(e) {await close();throw e;}
}
module.exports={demo};
if(require.main===module) {
  if(!process.stdout.isTTY || process.env.CI)throw Error("INTERACTIVE_LOCAL_TEST_ONLY");
  demo().then(({origin,key,close})=>{
    process.stdout.write("Simulação local · sessão de cinco minutos\n"+origin+"\nCódigo temporário de teste\n"+key+"\nCtrl+C para encerrar.\n");
    const timer=setTimeout(stop,300000);
    function stop(){clearTimeout(timer);close().catch(()=>{process.exitCode=1;});}
    process.once("SIGINT",stop);process.once("SIGTERM",stop);
  }).catch(()=>{console.error("Não foi possível iniciar o ensaio local.");process.exitCode=1;});
}
