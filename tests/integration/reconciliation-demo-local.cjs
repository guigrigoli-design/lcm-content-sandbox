"use strict";
const {cases}=require("../fixtures/reconciliation-cases.cjs");
const {serveExecutor,serveReconciliation}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo(){
  const cleanup=[];
  const close=async()=>{while(cleanup.length)await cleanup.pop()();};
  try{
    const {config,review}=await cases({after:fn=>cleanup.push(fn)});
    const executor=await serveExecutor(config);cleanup.push(executor.close);
    const reviewer=await serveReconciliation(review);cleanup.push(reviewer.close);
    return {executor,reviewer,close};
  }catch(e){await close();throw e;}
}
module.exports={demo};
if(require.main===module){
  if(!process.stdout.isTTY||process.env.CI)throw Error("INTERACTIVE_LOCAL_TEST_ONLY");
  demo().then(({executor,reviewer,close})=>{
    for(const [name,s] of [["Executor",executor],["Reconciliação",reviewer]])
      process.stdout.write(name+" · "+s.origin+"\nCódigo temporário de teste\n"+s.key+"\n");
    process.stdout.write("Sessões locais de cinco minutos. Ctrl+C para encerrar.\n");
    const timer=setTimeout(stop,300000);
    function stop(){clearTimeout(timer);close().catch(()=>{process.exitCode=1;});}
    process.once("SIGINT",stop);process.once("SIGTERM",stop);
  }).catch(()=>{console.error("Falha ao iniciar demonstração.");process.exitCode=1;});
}
