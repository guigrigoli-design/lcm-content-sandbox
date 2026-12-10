"use strict";
// Copy to the audited private directory; never use directly from a checkout.
// This release is deliberately synthetic-preview-only. No App or journal credentials.
const path=require("node:path");
const fs=require("node:fs");
const {createInterface}=require("node:readline/promises");
const PRIVATE="D:\\LCM-Sandbox\\private\\bootstrap\\cli-preview\\windows-private-bootstrap.cjs";
const ROOT="D:\\LCM-Sandbox\\cli-homologation";
const SDK="D:\\LCM-Sandbox\\private\\bootstrap\\auth-sdk\\node_modules\\@supabase\\supabase-js";
if(process.platform!=="win32"||fs.realpathSync(__filename).toLowerCase()!==PRIVATE.toLowerCase()||!process.stdin.isTTY||!process.stdout.isTTY)throw Error("PRIVATE_WINDOWS_BOOTSTRAP_REQUIRED");
const {createPreviewBootstrap}=require(path.join(ROOT,"tools/content-review/preview-bootstrap.cjs"));
const {EMAIL,totp}=require(path.join(ROOT,"tools/content-review/cli-homologation-helpers.cjs"));
const {createClient}=require(SDK);
if(require(path.join(SDK,"package.json")).version!=="2.120.0")throw Error("SDK_VERSION_DENIED");
let supplied,ready=false;
const ipc=typeof process.send==="function"&&process.connected;
function send(message){return new Promise((resolve,reject)=>process.send(message,e=>e?reject(Error("IPC_UNCONFIRMED")):resolve()));}
async function receive(){
 if(!ipc||ready)throw Error("IPC_REQUIRED");
 ready=true;
 const answer=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{process.removeListener("message",onMessage);reject(Error("IPC_TIMEOUT"));},10000);
  function onMessage(x){clearTimeout(timer);resolve(x);}
  process.once("message",onMessage);
 });
 await send({kind:"credentials-request"});
 const x=await answer;
 if(x?.kind!=="synthetic-credentials"||!EMAIL.test(x.email)||typeof x.password!=="string"||x.password.length<24||typeof x.secret!=="string")throw Error("SYNTHETIC_IDENTITY_REQUIRED");
 supplied=x;
 return {email:x.email,password:x.password};
}
// No terminal echo, command history, or disk storage for manually entered secrets.
async function hidden(prompt){
 if(!process.stdin.isTTY||!process.stdin.setRawMode)throw Error("INTERACTIVE_INPUT_REQUIRED");
 process.stderr.write(prompt);
 const input=process.stdin,old=input.isRaw;let value="";
 try{return await new Promise((resolve,reject)=>{
  const cleanup=()=>{input.removeListener("data",onData);};
  function onData(buf){
   for(const c of buf.toString("utf8")){
    if(c==="\u0003"){cleanup();reject(Error("INPUT_CANCELLED"));return;}
    if(c==="\r"||c==="\n"){cleanup();resolve(value);return;}
    if(c==="\x7f"||c==="\b")value=value.slice(0,-1);
    else if(c>=" "&&value.length<4096)value+=c;
   }
  }
  input.setRawMode(true);input.resume();input.on("data",onData);
 });}finally{input.setRawMode(Boolean(old));input.pause();process.stderr.write("\n");value="";}
}
async function interactive(){
 const rl=createInterface({input:process.stdin,output:process.stderr});
 let email;try{email=await rl.question("Synthetic sandbox email: ");}finally{rl.close();}
 if(!EMAIL.test(email))throw Error("SYNTHETIC_IDENTITY_REQUIRED");
 return {email,password:await hidden("Synthetic sandbox password: ")};
}
const boot=createPreviewBootstrap({createClient,publicKey:process.env.LCM_PREVIEW_PUBLIC_KEY,
 readCredentials:ipc?receive:interactive,
 readTotp:async()=>ipc?totp(supplied.secret):hidden("TOTP code: "),fetchImpl:globalThis.fetch});
if(ipc)process.send({kind:"bootstrap-ready"});
module.exports=Object.freeze({config:boot.config,getBearer:boot.getBearer,
 close:async()=>{try{await boot.close();}finally{supplied=null;}},
 report:async out=>{if(ipc){await send({kind:"preview-result",out});if(process.connected)process.disconnect();}},
 reportError:async code=>{if(ipc){await send({kind:"cli-error",code});if(process.connected)process.disconnect();}}
});