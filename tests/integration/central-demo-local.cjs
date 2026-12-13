"use strict";
const {central}=require("../fixtures/central-panel.cjs");
const {serveCentral}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo(){
  const cleanup=[];
  const close=async()=>{while(cleanup.length)await cleanup.pop()();};
  try{
    const {profiles}=await central({after:fn=>cleanup.push(fn)});
    const s=await serveCentral(profiles);cleanup.push(s.close);
    return {origin:s.origin,keys:s.keys,close};
  }catch(e){await close();throw e;}
}
module.exports={demo};
if(require.main===module){
  if(!process.stdout.isTTY||process.env.CI)throw Error("INTERACTIVE_LOCAL_TEST_ONLY");
  demo().then(({origin,keys,close})=>{
    process.stdout.write("Central local · cinco minutos\n"+origin+"\nUse uma janela por perfil.\n");
    for(const [role,name] of Object.entries({author:"Autor",reviewer:"Revisor",executor:"Executor",reconciler:"Reconciliador",manager:"Gestor"}))
      process.stdout.write(name+" · "+keys[role]+"\n");
    const timer=setTimeout(stop,300000);
    function stop(){clearTimeout(timer);close().catch(()=>{process.exitCode=1;});}
    process.once("SIGINT",stop);process.once("SIGTERM",stop);
  }).catch(()=>{console.error("Falha ao iniciar a central.");process.exitCode=1;});
}
