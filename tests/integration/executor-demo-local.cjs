"use strict";
// Interactive local demonstration with synthetic records only. No connection to PostgreSQL.
const {pair}=require("../fixtures/executor-proposal.cjs");
const {serveExecutor}=require("../../tools/admin-center/serve-executor-local.cjs");
async function demo() {
  const cleanup=[];
  const close=async()=>{while(cleanup.length)await cleanup.pop()();};
  try {
    const {config}=await pair({after:fn=>cleanup.push(fn)},true);
    const server=await serveExecutor(config);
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
