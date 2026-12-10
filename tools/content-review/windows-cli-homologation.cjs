"use strict";
// Real Windows-only operator test. No service key, bearer or TOTP seed in argv/env/files.
const path=require("node:path"),{execFileSync,fork}=require("node:child_process"),{randomUUID,randomBytes}=require("node:crypto");
const {AUTH,UUID,EMAIL,parseStatus,totp,localSetupFetch,validateCliResult,deleteSyntheticUser}=require("./cli-homologation-helpers.cjs");
const ROOT="D:\\LCM-Sandbox\\cli-homologation",PRIVATE="D:\\LCM-Sandbox\\private\\bootstrap\\cli-preview\\windows-private-bootstrap.cjs";
const SDK="D:\\LCM-Sandbox\\private\\bootstrap\\auth-sdk\\node_modules\\@supabase\\supabase-js";
const BASE="fe1188dea41866db08af7be0b0d0e63a57c7a0de";
const CLI=path.join(ROOT,"tools/content-review/local-command.cjs");
const ok=r=>{if(r.error)throw Error("LOCAL_API_UNCONFIRMED");return r.data;};
const pass=x=>console.log("PASS: "+x);
function quiet(exe,args){return execFileSync(exe,args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],windowsHide:true,timeout:30000,maxBuffer:1024*1024}).trim();}
function sql(docker,query){return quiet(docker,["--context","desktop-linux","exec","supabase_db_lcm-auth-local","psql","-X","-w","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-qAt","-c",query]);}
function counts(docker){return sql(docker,"select (select count(*) from auth.users)||','||(select count(*) from public.lcm_profiles)||','||(select count(*) from public.lcm_invite_attempts)||','||(select count(*) from auth.sessions)||','||(select count(*) from auth.mfa_factors)");}
function sessions(docker,id){if(!UUID.test(id))throw Error("ID_UNCONFIRMED");return sql(docker,"select count(*) from auth.sessions where user_id = '"+id+"'::uuid");}
function childRun(args,publicKey,creds,negative=false){
 return new Promise((resolve,reject)=>{
  // Only required operating-system variables; no service key or existing GitHub credentials.
  const env={};for(const k of ["SystemRoot","WINDIR","PATH","PATHEXT","TEMP","TMP","USERPROFILE","APPDATA","LOCALAPPDATA","ComSpec"])if(process.env[k])env[k]=process.env[k];
  env.LCM_LOCAL_BOOTSTRAP=PRIVATE;env.LCM_PREVIEW_PUBLIC_KEY=publicKey;
  const child=fork(CLI,args,{cwd:ROOT,env,execArgv:[],stdio:["inherit","inherit","inherit","ipc"]});
  let ready=0,requests=0,results=0,denials=0,valid=false,bad=false;
  const timer=setTimeout(()=>{bad=true;child.kill();},90000);
  child.on("message",m=>{
   if(m?.kind==="bootstrap-ready"&&++ready===1)return;
   if(m?.kind==="credentials-request"&&!negative&&ready===1&&++requests===1){child.send({kind:"synthetic-credentials",...creds},e=>{if(e){bad=true;child.kill();}});return;}
   if(m?.kind==="cli-error"&&negative&&ready===1&&requests===0&&m.code==="DRAFT_WRITE_DISABLED"&&++denials===1)return;
   if(m?.kind==="preview-result"&&!negative&&requests===1&&++results===1){try{valid=validateCliResult(m.out,args[1],BASE);}catch{bad=true;}return;}
   bad=true;child.kill();
  });
  child.on("error",()=>{bad=true;});
  child.on("close",code=>{
   clearTimeout(timer);
   if(!bad&&ready===1&&(negative?code===1&&requests===0&&results===0&&denials===1:code===0&&requests===1&&results===1&&valid))resolve();
   else reject(Error("CLI_CHILD_UNCONFIRMED"));
  });
 });
}
async function main(){
 if(process.platform!=="win32"||!process.stdin.isTTY||!process.stdout.isTTY||process.argv.length!==5||process.argv[4]!=="--synthetic-cli-only")throw Error("WINDOWS_INTERACTIVE_REQUIRED");
 const [pwsh,docker]=process.argv.slice(2,4);
 if(!path.win32.isAbsolute(pwsh)||!path.win32.isAbsolute(docker)||path.basename(pwsh).toLowerCase()!=="pwsh.exe"||path.basename(docker).toLowerCase()!=="docker.exe")throw Error("TRUSTED_EXECUTABLE_REQUIRED");
 if(counts(docker)!=="0,0,0,0,0")throw Error("EMPTY_SANDBOX_REQUIRED");pass("EMPTY_SANDBOX");
 const raw=quiet(pwsh,["-NoLogo","-NoProfile","-NonInteractive","-Command","& 'D:\\LCM-Sandbox\\auth-local\\node_modules\\.bin\\supabase.cmd' status -o env --workdir 'D:\\LCM-Sandbox\\auth-local'; exit $LASTEXITCODE"]);
 const {publicKey,service}=parseStatus(raw);
 const {createClient}=require(SDK);if(require(path.join(SDK,"package.json")).version!=="2.120.0")throw Error("SDK_VERSION_DENIED");
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:localSetupFetch(globalThis.fetch)}};
 const admin=createClient(AUTH,service,opts),setup=createClient(AUTH,publicKey,opts);
 const email="lcm-cli-"+randomUUID()+"@example.invalid",password=randomBytes(32).toString("hex")+"aA!1";
 let id,secret,logged=false,stage="CREATE",failed=false;
 try{
  const u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true}));
  id=u.user?.id;if(!UUID.test(id))throw Error("USER_UNCONFIRMED");
  stage="PROFILE";ok(await admin.from("lcm_profiles").insert({user_id:id,display_name:"Synthetic CLI administrator",role:"administrator",domain_id:null,active:true}));
  stage="MFA";ok(await setup.auth.signInWithPassword({email,password}));logged=true;
  const factor=ok(await setup.auth.mfa.enroll({factorType:"totp",friendlyName:"Synthetic CLI"}));secret=factor.totp?.secret;
  ok(await setup.auth.mfa.challengeAndVerify({factorId:factor.id,code:totp(secret)}));
  ok(await setup.auth.signOut({scope:"local"}));logged=false;
  if(sessions(docker,id)!=="0")throw Error("SETUP_SESSION_RESIDUAL");pass("SYNTHETIC_MFA_READY");
  stage="NEWS";await childRun(["preview","news"],publicKey,{email,password,secret});
  if(sessions(docker,id)!=="0")throw Error("NEWS_SESSION_RESIDUAL");pass("CLI_NEWS_PREVIEW_AND_LOGOUT");
  stage="EVENTS";await childRun(["preview","events"],publicKey,{email,password,secret});
  if(sessions(docker,id)!=="0")throw Error("EVENT_SESSION_RESIDUAL");pass("CLI_EVENTS_PREVIEW_AND_LOGOUT");
  stage="WRITE_DISABLED";await childRun(["submit","news","0".repeat(64)],publicKey,null,true);
  if(sessions(docker,id)!=="0")throw Error("SUBMIT_SESSION_RESIDUAL");pass("CLI_SUBMIT_DENIED_BEFORE_CREDENTIALS");
 }catch{failed=true;console.error("FAIL: "+stage);}
 finally{
  if(logged)try{ok(await setup.auth.signOut({scope:"local"}));}catch{failed=true;}
  if(id&&UUID.test(id))try{
   const status=await deleteSyntheticUser({id,service,fetchImpl:globalThis.fetch,confirm:async target=>{
    if(!UUID.test(target)||target!==id||!EMAIL.test(email))return false;
    // Only the identity created by this run; no other users, sessions or invites.
    // A failed profile insertion may leave zero profiles; never delete a foreign profile.
    const q="select count(*) from auth.users u where u.id = '"+target+"'::uuid and u.email = '"+email+"' and (select count(*) from auth.users)=1 and (select count(*) from auth.sessions)=0 and (select count(*) from public.lcm_invite_attempts)=0 and not exists (select 1 from public.lcm_profiles p where p.user_id is distinct from u.id or p.display_name is distinct from 'Synthetic CLI administrator' or p.role is distinct from 'administrator')";
    return sql(docker,q)==="1";
   }});
   pass("SYNTHETIC_DELETE_HTTP_"+status);
  }catch(e){failed=true;const code=e?.message;console.error("FAIL: "+(/^CLEANUP_(INPUT_DENIED|IDENTITY_UNCONFIRMED|TRANSPORT_UNCONFIRMED|RESPONSE_UNCONFIRMED|HTTP_[1-5][0-9]{2})$/.test(code||"")?code:"CLEANUP_UNCONFIRMED"));}

  secret=null;
  try{if(counts(docker)!=="0,0,0,0,0")throw Error();pass("SYNTHETIC_CLEANUP");}catch{failed=true;console.error("FAIL: SYNTHETIC_CLEANUP");}
 }
 if(failed)throw Error("CLI_NOT_APPROVED");pass("WINDOWS_CLI_APPROVED");
}
if(require.main===module)main().catch(()=>{console.error("FAIL: WINDOWS_CLI_NOT_APPROVED");process.exitCode=1;});