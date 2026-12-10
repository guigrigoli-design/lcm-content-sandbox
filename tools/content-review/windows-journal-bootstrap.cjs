"use strict";
// Standalone connector candidate; never attached to preview bootstrap.
const {execFileSync}=require("node:child_process");
const path=require("node:path");
const target=Object.freeze({host:"127.0.0.1",port:5432,database:"lcm_sandbox",user:"lcm_sandbox_writer_login"});
function createWindowsWriterPasswordReader({pwsh}={}){
 if(process.platform!=="win32"||typeof pwsh!=="string"||!path.win32.isAbsolute(pwsh)||path.win32.basename(pwsh).toLowerCase()!=="pwsh.exe")throw Error("WINDOWS_PWSH_REQUIRED");
 // Operator must independently verify executable and ACL of credential directory.
 const script="$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $s=$null; try { $s=(Get-Content -LiteralPath 'D:\\LCM-Sandbox\\private\\credentials\\writer.enc' -Raw).Trim() | ConvertTo-SecureString; [Console]::Write([Net.NetworkCredential]::new('', $s).Password) } finally { if ($s) { $s.Dispose() } }";
 return ()=>{
  try{
   const value=execFileSync(pwsh,["-NoLogo","-NoProfile","-NonInteractive","-Command",script],{encoding:"utf8",stdio:["ignore","pipe","pipe"],windowsHide:true,timeout:10000,maxBuffer:65536});
   if(typeof value!=="string"||value.length<24||value.length>4096||/[\r\n\0]/.test(value))throw Error();
   return value;
  }catch{throw Error("DPAPI_RECOVERY_UNCONFIRMED");}
 };
}
function createJournalConnector({Client,readWriterPassword}={}){
 if(typeof Client!=="function"||typeof readWriterPassword!=="function")throw Error("JOURNAL_DEPENDENCIES_REQUIRED");
 return async config=>{
  if(!config||Object.keys(config).length!==4||Object.keys(target).some(k=>config[k]!==target[k]))throw Error("JOURNAL_DESTINATION_DENIED");
  if(Object.keys(process.env).some(k=>/^PG/i.test(k)))throw Error("JOURNAL_ENVIRONMENT_DENIED");
  let client;
  try{
   client=new Client({...target,password:readWriterPassword,ssl:false,connectionTimeoutMillis:5000,statement_timeout:5000,application_name:"LCM-Sandbox-Journal"});
   await client.connect();
   return Object.freeze({query:(sql,args)=>client.query(sql,args),close:()=>client.end()});
  }catch{if(client)try{await client.end();}catch{}throw Error("JOURNAL_CONNECTION_UNCONFIRMED");}
 };
}
module.exports={createWindowsWriterPasswordReader,createJournalConnector};