import {mountReview} from "/app.mjs";
const form=document.getElementById("login"),field=document.getElementById("key");
form.onsubmit=async event=>{
 event.preventDefault();
 let key=field.value;
 field.value="";
 if(!key)return;
 const send=async cmd=>{
  const response=await fetch("/console",{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
   headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify(cmd),signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error("REVIEW_BLOCKED");
  return response.json();
 };
 await mountReview({send,disconnect:()=>{key="";}});
};
