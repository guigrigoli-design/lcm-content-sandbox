"use strict";
const {panel}=require("../fixtures/governance-panel.cjs");
const {serveGovernance}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo(){
  const cleanup=[];
  const close=async()=>{while(cleanup.length)await cleanup.pop()();};
  try{
    const {config}=await panel({after:fn=>cleanup.push(fn)});
    const s=await serveGovernance(config);cleanup.push(s.close);
    return {origin:s.origin,key:s.key,close};
  }catch(e){await close();throw e;}
}
module.exports={demo};
if(require.main===module){
  if(!process.stdout.isTTY||process.env.CI)throw Error("INTERACTIVE_LOCAL_TEST_ONLY");
  demo().then(({origin,key,close})=>{
    process.stdout.write("Designações · sessão local de cinco minutos\n"+origin+"\nCódigo temporário de teste\n"+key+"\nCtrl+C para encerrar.\n");
    const timer=setTimeout(stop,300000);
    function stop(){clearTimeout(timer);close().catch(()=>{process.exitCode=1;});}
    process.once("SIGINT",stop);process.once("SIGTERM",stop);
  }).catch(()=>{console.error("Falha ao iniciar demonstração.");process.exitCode=1;});
}
