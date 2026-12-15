"use strict";
const {central}=require("../fixtures/central-panel.cjs");
const {serveCentral}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo({review=false,supervision=false}={}){
  const cleanup=[];
  const close=async()=>{while(cleanup.length)await cleanup.pop()();};
  try{
    const {profiles}=await central({after:fn=>cleanup.push(fn)});
    let state;
    if(review){
      const fs=require("node:fs"),{join}=require("node:path");
      const {openStore}=require("../../tools/admin-center/reviewer/checkpoint-store.cjs");
      const {createReviewCenter}=await import("../../tools/admin-center/reviewer/center.mjs");
      const dir=fs.mkdtempSync(join(require("node:os").tmpdir(),"lcm-review-"));
      cleanup.push(()=>fs.rmSync(dir,{recursive:true,force:true}));
      const checkpoints=openStore(dir,require("node:crypto").randomBytes(32));
      cleanup.push(()=>checkpoints.close());
      state=(await import("./reviewer-demo.mjs")).fixture();
      profiles.reviewer=createReviewCenter({...state.config,checkpoints});
    }
    let issuerState;
    if(supervision){
      const {dispatch,state}=require("./supervision-demo-local.cjs").fixture();
      profiles.issuer=require("../../tools/admin-center/supervision/central.cjs").createIssuerCentral({mode:"local-test",dispatch});
      issuerState=state;
    }
    const s=await serveCentral(profiles);cleanup.push(s.close);
    return {origin:s.origin,keys:s.keys,close,state,issuerState};
  }catch(e){await close();throw e;}
}
module.exports={demo};
if(require.main===module){
  if(!process.stdout.isTTY||process.env.CI)throw Error("INTERACTIVE_LOCAL_TEST_ONLY");
  demo({review:process.argv.includes("--review-desk")||process.argv.includes("--unified"),supervision:process.argv.includes("--unified")}).then(({origin,keys,close})=>{
    process.stdout.write("Central local · cinco minutos\n"+origin+"\nUse uma janela por perfil.\n");
    for(const [role,name] of Object.entries({author:"Autor",reviewer:"Revisor",executor:"Executor",reconciler:"Reconciliador",manager:"Gestor",...(keys.issuer?{issuer:"Emissor de designações"}:{})}))
      process.stdout.write(name+" · "+keys[role]+"\n");
    const timer=setTimeout(stop,300000);
    function stop(){clearTimeout(timer);close().catch(()=>{process.exitCode=1;});}
    process.once("SIGINT",stop);process.once("SIGTERM",stop);
  }).catch(()=>{console.error("Falha ao iniciar a central.");process.exitCode=1;});
}
