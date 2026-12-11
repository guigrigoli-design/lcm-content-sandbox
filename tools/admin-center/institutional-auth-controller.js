/* LCM Auth prototype — no project data, no browser persistence. */
(function(root){
"use strict";
function createAuthController(client,notify=()=>{},diagnostic=()=>{}){
 let state={phase:"login",profile:null,error:"",message:"",factorId:null,secret:""};
 let epoch=0,expectedSignOutEpoch=null;
 async function signOutLocally(token){
  expectedSignOutEpoch=token;
  try{return await client.auth.signOut({scope:"local"});}
  finally{if(expectedSignOutEpoch===token)expectedSignOutEpoch=null;}
 }
 const emit=(patch)=>{state={...state,...patch};notify({...state});return {...state};};
 const clear=()=>({profile:null,factorId:null,secret:"",error:"",message:""});
 const unwrap=(r,stage="auth")=>{if(r.error){const code=String(r.error.code||r.error.status||"rejected");diagnostic({stage,code:/^[a-zA-Z0-9_-]{1,80}$/.test(code)?code:"rejected"});throw Error("Auth operation rejected");}return r.data;};
 async function resolve(){
  const token=++epoch;
  emit({...clear(),phase:"busy"});
  try{
   const {user}=unwrap(await client.auth.getUser(),"getUser");
   if(!user){diagnostic({stage:"getUser",code:"no_user"});throw Error("No verified identity");}
   const rows=unwrap(await client.rpc("lcm_access_context"),"accessContext");
   if(token!==epoch)return;
   const p=Array.isArray(rows)&&rows.length===1?rows[0]:null;
   if(!p||p.user_id!==user.id||!["researcher","coordinator","administrator"].includes(p.role)){
    diagnostic({stage:"profile",code:p?"invalid_identity_or_role":"missing_profile"});await signOutLocally(token);if(token===epoch)emit({...clear(),phase:"login",error:"Acesso não autorizado."});return;
   }
   const aal=unwrap(await client.auth.mfa.getAuthenticatorAssuranceLevel(),"assuranceLevel");
   if(token!==epoch)return;
   if(p.mfa_required|| (aal.nextLevel==="aal2"&&aal.currentLevel!=="aal2")){
    const factors=unwrap(await client.auth.mfa.listFactors()).totp||[];
    if(token!==epoch)return;
    const verified=factors.find(f=>f.status==="verified");
    return emit({...clear(),phase:verified?"challenge":"enroll",factorId:verified?.id||null});
   }
   if(p.access_granted!==true||(p.role==="administrator"&&aal.currentLevel!=="aal2")){diagnostic({stage:"authorization",code:"denied"});throw Error("Access denied");}
   return emit({...clear(),phase:"authorized",profile:{id:p.user_id,name:p.display_name,role:p.role,domain:p.domain_id}});
  }catch{if(token===epoch)emit({...clear(),phase:"login",error:"Não foi possível validar o acesso. Tente novamente."});}
 }
 async function login(email,password){
  const token=++epoch;emit({...clear(),phase:"busy"});
  try{unwrap(await client.auth.signInWithPassword({email:email.trim().toLowerCase(),password}),"signInWithPassword");if(token===epoch)await resolve();}
  catch{if(token===epoch)emit({...clear(),phase:"login",error:"Não foi possível autenticar. Verifique os dados ou tente novamente."});}
 }
 async function logout(){
  const token=++epoch;emit({...clear(),phase:"busy"});
  try{unwrap(await signOutLocally(token));}
  catch{if(token===epoch)emit({...clear(),phase:"login",error:"Sessão local encerrada na interface; revogação remota não confirmada. Feche a página."});return;}
  if(token===epoch)emit({...clear(),phase:"login"});
 }
 async function startMfa(){
  const token=++epoch;emit({...clear(),phase:"busy"});
  try{
   const factors=unwrap(await client.auth.mfa.listFactors(),"listFactors");
   if(token!==epoch)return;
   const pending=(factors.all||[]).filter(f=>f.factor_type==="totp"&&f.status==="unverified"&&f.friendly_name==="LCM"&&typeof f.id==="string");
   for(const f of pending){
    if(token!==epoch)return;
    unwrap(await client.auth.mfa.unenroll({factorId:f.id}),"unenrollPendingMfa");
   }
   if(token!==epoch)return;
   const f=unwrap(await client.auth.mfa.enroll({factorType:"totp",friendlyName:"LCM"}),"enrollMfa");
   if(token===epoch)emit({phase:"challenge",factorId:f.id,secret:f.totp.secret});
  }
  catch{if(token===epoch)emit({...clear(),phase:"enroll",error:"Não foi possível iniciar o MFA."});}
 }
 async function verify(code){
  if(!/^\d{6}$/.test(code)||!state.factorId)return emit({error:"Informe o código de seis dígitos."});
  const token=++epoch,id=state.factorId;emit({phase:"busy",error:""});
  try{unwrap(await client.auth.mfa.challengeAndVerify({factorId:id,code}));if(token===epoch)await resolve();}
  catch{if(token===epoch)emit({phase:"challenge",error:"Código inválido ou expirado."});}
 }
 async function recover(email,redirectTo){
  const token=++epoch;emit({...clear(),phase:"busy"});
  try{await client.auth.resetPasswordForEmail(email.trim().toLowerCase(),{redirectTo});}
  catch{} // Generic response prevents account enumeration.
  if(token===epoch)emit({...clear(),phase:"login",message:"Se o endereço estiver autorizado, o serviço poderá enviar instruções. Verifique sua caixa de entrada."});
 }
 function passwordSetup(){++epoch;emit({...clear(),phase:"password"});}
 async function setPassword(password){
  if(state.phase!=="password"||password.length<12)return emit({error:"Use pelo menos 12 caracteres."});
  const token=++epoch;emit({...clear(),phase:"busy"});
  try{unwrap(await client.auth.updateUser({password}));if(token===epoch)await logout();}
  catch{if(token===epoch)emit({...clear(),phase:"password",error:"Não foi possível definir a senha."});}
 }
 function signedOut(){
  // Auth emits SIGNED_OUT synchronously during signOut. Do not invalidate our own
  // pending operation or erase its user-facing denial/remote-failure message.
  if(expectedSignOutEpoch===epoch)return;
  ++epoch;emit({...clear(),phase:"login"});
 }
 return {get state(){return {...state};},login,resolve,logout,startMfa,verify,recover,passwordSetup,setPassword,signedOut};
}
root.createLcmAuthController=createAuthController;
if(typeof module!=="undefined")module.exports={createAuthController};
})(typeof globalThis!=="undefined"?globalThis:this);
