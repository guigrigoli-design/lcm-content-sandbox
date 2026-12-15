// Rehearsal-only UI. Access admission is external to this script.
// Never persist credentials or use a real institutional token in this fixture.
const $=id=>document.getElementById(id);
let bearer="",generation=0,pending=null;
function clear(message){
 generation++;pending?.abort();pending=null;bearer="";
 $("key").value="";$("queue").replaceChildren();$("workspace").hidden=true;
 $("exit").hidden=true;$("login").hidden=false;$("refresh").disabled=false;
 $("status").textContent=message;
}
async function list(){
 if(!bearer||pending)return;
 const g=generation,controller=new AbortController();pending=controller;
 $("refresh").disabled=true;$("status").textContent="Consultando a fila.";
 try{
  const r=await fetch("/console",{method:"POST",mode:"same-origin",credentials:"omit",cache:"no-store",redirect:"error",
   headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json"},
   body:JSON.stringify({action:"list",page:"received"}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
  if(!r.ok||!r.headers.get("content-type")?.startsWith("application/json"))throw Error("BLOCKED");
  const body=await r.json();
  if(g!==generation||!bearer)return;
  if(!Array.isArray(body.items)||body.items.length>100)throw Error("BLOCKED");
  const nodes=body.items.map(x=>{
   if(typeof x.title!=="string"||x.title.length>260||!Number.isSafeInteger(x.version))throw Error("BLOCKED");
   const node=document.createElement("li");node.textContent=x.title+" — versão "+x.version;return node;
  });
  $("queue").replaceChildren(...nodes);
  $("status").textContent=nodes.length?"Fila consultada. Nenhuma decisão pode ser registrada.":"Nenhuma proposta disponível.";
 }catch{if(g===generation)clear("Consulta indisponível. A credencial local foi descartada.");}
 finally{if(g===generation){pending=null;$("refresh").disabled=false;}}
}
$("login").addEventListener("submit",event=>{
 event.preventDefault();if(bearer||pending)return;
 const value=$("key").value;$("key").value="";
 if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)||value.length>16384){clear("Credencial de teste inválida.");return;}
 bearer=value;generation++;$("login").hidden=true;$("exit").hidden=false;$("workspace").hidden=false;void list();
});
$("refresh").addEventListener("click",()=>void list());
$("exit").addEventListener("click",()=>{clear("Consulta local encerrada. A sessão no provedor não foi revogada.");$("key").focus();});
window.addEventListener("pagehide",()=>clear(""));
