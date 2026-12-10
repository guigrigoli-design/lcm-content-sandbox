"use strict";
// Local CLI only. A separately reviewed private bootstrap must supply real adapters.
const fs=require("node:fs"),path=require("node:path");
const {createLocalExecutor}=require("./local-executor.cjs");
const {createInterface}=require("node:readline/promises");
function parseArgs(args){
 if(!Array.isArray(args)||!["preview","submit"].includes(args[0])||!["news","events"].includes(args[1])||(args[0]==="preview"?args.length!==2:args.length!==3||!/^[a-f0-9]{64}$/.test(args[2])))throw Error("INVALID_COMMAND");
 return {mode:args[0],type:args[1],digest:args[2]};
}
async function runCommand(args,{executor,getBearer,confirm}){
 const cmd=parseArgs(args);
 if(typeof getBearer!=="function")throw Error("LOCAL_SESSION_REQUIRED");
 if(cmd.mode==="submit"&&(typeof confirm!=="function"||await confirm()!=="SANDBOX_DRAFT_ONLY"))throw Error("OPERATOR_CONFIRMATION_REQUIRED");
 const bearer=await getBearer();
 if(cmd.mode==="preview")return executor.preview({bearer,type:cmd.type});
 return executor.submit({bearer,type:cmd.type,approvedDigest:cmd.digest,confirmation:"SANDBOX_DRAFT_ONLY"});
}
function privateBootstrap(filename){
 if(typeof filename!=="string"||!path.isAbsolute(filename))throw Error("PRIVATE_BOOTSTRAP_REQUIRED");
 const resolved=fs.realpathSync(filename),root=fs.realpathSync(path.resolve(__dirname,"../..")),relative=path.relative(root,resolved),stat=fs.statSync(resolved);
 if(relative===""||(!relative.startsWith(".."+path.sep)&&relative!==".."&&!path.isAbsolute(relative))||!stat.isFile()||path.extname(resolved)!==".cjs")throw Error("PRIVATE_BOOTSTRAP_REQUIRED");
 if(process.platform!=="win32"&&((stat.mode&0o077)!==0||stat.uid!==process.getuid()))throw Error("PRIVATE_BOOTSTRAP_PERMISSIONS");
 // On Windows the operator must check NTFS ACLs before use; not asserted here.
 return require(resolved);
}
async function main(){
 let bootstrap;
 try{
  if(process.env.CI||process.env.GITHUB_ACTIONS||!process.stdin.isTTY||!process.stdout.isTTY)throw Error("LOCAL_INTERACTIVE_ONLY");
  const args=process.argv.slice(2),cmd=parseArgs(args);
  bootstrap=privateBootstrap(process.env.LCM_LOCAL_BOOTSTRAP);
  if(cmd.mode==="submit"&&bootstrap.config?.enableDraftWrites!==true)throw Error("DRAFT_WRITE_DISABLED");
  const executor=createLocalExecutor(bootstrap.config);
  const confirm=async()=>{const rl=createInterface({input:process.stdin,output:process.stdout});try{return await rl.question("Confirm only the reviewed synthetic draft by typing SANDBOX_DRAFT_ONLY: ");}finally{rl.close();}};
  const out=await runCommand(args,{executor,getBearer:bootstrap.getBearer,confirm});
  if(typeof bootstrap.close==="function")await bootstrap.close();
  if(typeof bootstrap.report==="function")await bootstrap.report(out);
  bootstrap=null;
  process.stdout.write(JSON.stringify(out,null,2)+"\n");
 }catch(e){
  const known=new Set(["RECONCILIATION_REQUIRED","PREVIEW_DENIED","SUBMISSION_UNCONFIRMED_STOP","DRAFT_WRITE_DISABLED","OPERATOR_CONFIRMATION_REQUIRED","LOCAL_INTERACTIVE_ONLY","INVALID_COMMAND","PRIVATE_BOOTSTRAP_REQUIRED","PRIVATE_BOOTSTRAP_PERMISSIONS"]);
  const code=known.has(e?.message)?e.message:"LOCAL_EXECUTION_UNCONFIRMED_STOP";
  process.stderr.write(code+"\n");
  if(typeof bootstrap?.reportError==="function")try{await bootstrap.reportError(code);}catch{/* exit remains nonzero */}process.exitCode=1;
 }finally{
  if(typeof bootstrap?.close==="function")try{await bootstrap.close();}catch{process.stderr.write("BOOTSTRAP_SESSION_CLOSE_UNCONFIRMED\n");process.exitCode=1;}
 }
}
if(require.main===module)void main();
module.exports={parseArgs,runCommand};
