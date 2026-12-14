"use strict";
const {serveReview}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo(){
 const state=(await import("./reviewer-demo.mjs")).fixture();
 const service=await serveReview(state.send);
 return {...service,state};
}
module.exports={demo};
if(require.main===module){
 if(!process.stdout.isTTY||process.env.CI)throw Error("LOCAL_ONLY");
 demo().then(({origin,keys,close})=>{
  process.stdout.write("Central local de testes · cinco minutos\n"+origin+"\nCódigo temporário do revisor · "+keys.reviewer+"\n");
  const timer=setTimeout(stop,300000);
  function stop(){clearTimeout(timer);void close();}
  process.once("SIGINT",stop);process.once("SIGTERM",stop);
 });
}
