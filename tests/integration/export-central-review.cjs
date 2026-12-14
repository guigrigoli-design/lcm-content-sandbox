"use strict";
// Build the same local shell with its transport replaced by the in-memory exercise.
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const read=path=>readFileSync(join(__dirname,path),"utf8");
const dir="../../tools/admin-center/",desk=dir+"reviewer/";
const body=path=>read(path).replace(/^import .*;$/gm,"").replace(/^export function /gm,"function ");
function exportCentral(){
 const bundle=(name,path)=>"const "+name+"=(()=>{"+body(path)+";return "+name+"})();";
 const shell=read(dir+"central-local.js")
  .replace(/  async function call\(body\)\{[\s\S]*?\n  \}/,`  async function call(body){
    demo.lose=demo.hidden=$("lost").checked;
    return dispatch({page,...body});
  }`)
  .replace('const {mountReview}=await import("/app.mjs");',"")
  .replace('window.addEventListener("pagehide",reset);',`$("logout").onclick=()=>location.reload();
  $("lost").onchange=()=>{if(page==="home")run(()=>show("home"));};
  run(()=>show("home"));`);
 const script=[
  bundle("createDecisionFlow","../../tools/content-review/review-recovery/panel.mjs"),
  bundle("createReviewDesk",desk+"desk.mjs"),bundle("createReviewCenter",desk+"center.mjs"),
  body("reviewer-demo.mjs"),body(desk+"app.mjs"),
  "const demo=fixture(),dispatch=createReviewCenter(demo.config);",shell
 ].join("\n");
 if(/<\/script|fetch\(|import\(/i.test(script))throw Error("OFFLINE_BUILD_BLOCKED");
 return read(dir+"central-local.html")
  .replace('<link rel="stylesheet" href="/executor.css">','<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><style>'+read(dir+"executor-local.css")+
   '.exercise{display:flex;align-items:center;gap:12px;padding:14px 18px;background:#fff9e9;border-left:4px solid #c5a059;font-size:14px}.exercise input{width:20px;height:20px;flex:none}#cards button:hover{background:#29593e}</style>')
  .replace('<link rel="stylesheet" href="/review.css">',"<style>"+read(desk+"review.css")+"</style>")
  .replace('<script defer src="/executor.js"></script>',"")
  .replace('Encerrar sessão','Reiniciar demonstração')
  .replace('AMBIENTE LOCAL · SIMULAÇÃO','03G.6H · DEMONSTRAÇÃO OFFLINE')
  .replace('Acesso por competência · Dados fictícios · Sem publicação','Abra uma proposta, confira o conteúdo e registre uma decisão fictícia. Recarregar a página apaga o ensaio.')
  .replace(/<form id="access">[\s\S]*?<\/form>/,'<form id="access" hidden><input id="key" type="hidden"></form><label class="exercise"><input id="lost" type="checkbox">Simular falha na confirmação. Desmarque para consultar o comprovante.</label>')
  .replace("</body>",()=>'<script type="module">'+script+"</script></body>");
}
module.exports={exportCentral};
if(require.main===module)process.stdout.write(exportCentral());
