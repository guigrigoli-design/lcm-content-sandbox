import {mountReview} from "/app.mjs";
const form=document.getElementById("login"),field=document.getElementById("key");
let mounting=false,epoch=0;
form.onsubmit=async event=>{
 event.preventDefault();if(mounting)return;
 let key=field.value;field.value="";if(!key)return;
 mounting=true;const generation=++epoch;let closed=false;
 const send=async cmd=>{
  if(closed||epoch!==generation)throw Error("REVIEW_BLOCKED");
  const bearer=key;
  const response=await fetch("/console",{method:"POST",mode:"same-origin",cache:"no-store",credentials:"omit",redirect:"error",
   headers:{"Content-Type":"application/json",Authorization:"Bearer "+bearer},
   body:JSON.stringify(cmd.action==="logout"?cmd:{page:"received",...cmd}),signal:AbortSignal.timeout(9000)});
  if(closed||epoch!==generation||!response.ok||!response.headers.get("content-type")?.startsWith("application/json"))throw Error("REVIEW_BLOCKED");
  return response.json();
 };
 try{await mountReview({send,disconnect:()=>{closed=true;key="";++epoch;}});}
 finally{mounting=false;}
};
