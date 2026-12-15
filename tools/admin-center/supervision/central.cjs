"use strict";
// The server selects this adapter by its issuer-only session key. A browser page
// or role string never selects a handler. The underlying console revalidates AAL2.
const check=ok=>{if(!ok)throw Error("ISSUER_CENTRAL_BLOCKED");};
const exact=(x,s)=>x&&Object.keys(x).sort().join(",")===s;
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
function createIssuerCentral({mode,dispatch}){
 check(mode==="local-test"&&typeof dispatch==="function");
 let closed=false,busy=false,section=false;
 const meta={section:"supervision",profile:"Emissor",title:"Supervisão das designações"};
 return async cmd=>{
  check(!closed&&!busy&&cmd&&typeof cmd==="object");
  busy=true;
  try{
   if(exact(cmd,"action")&&cmd.action==="logout"){
    closed=true;section=false;await dispatch({action:"logout"});return {closed:true};
   }
   if((exact(cmd,"action,page")&&cmd.action==="list"&&["home","supervision"].includes(cmd.page))||
      (section&&exact(cmd,"action,after,page")&&cmd.action==="list"&&cmd.page==="supervision"&&uuid(cmd.after))){
    section=false;
    const {page}=await dispatch({action:"list",after:cmd.after??null,limit:10});
    section=cmd.page==="supervision";
    return {...meta,supervision:page};
   }
   check(section&&exact(cmd,"action,id,page")&&cmd.action==="history"&&cmd.page==="supervision"&&uuid(cmd.id));
   const {history}=await dispatch({action:"history",id:cmd.id});
   return {history};
  }catch(e){section=false;throw e;}
  finally{busy=false;}
 };
}
module.exports={createIssuerCentral};
