"use strict";
// Single-file review exercise. No authentication, browser storage or network transport.
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const read=path=>readFileSync(join(__dirname,path),"utf8");
const dir="../../tools/admin-center/reviewer/";
const moduleBody=path=>read(path).replace(/^import .*;$/gm,"").replace(/^export function /gm,"function ");
function exportReview(){
 const script=[
  "const createDecisionFlow=(()=>{"+moduleBody("../../tools/content-review/review-recovery/panel.mjs")+";return createDecisionFlow})();",
  "const createReviewDesk=(()=>{"+moduleBody(dir+"desk.mjs")+";return createReviewDesk})();",
  moduleBody("reviewer-demo.mjs"),moduleBody(dir+"app.mjs"),
  `const demo=fixture();
   const start=()=>mountReview({
    send:async cmd=>{
     if(cmd.action==="write")demo.lose=$("lost").checked;
     return demo.send(cmd);
    },
    disconnect:()=>{}
   });
   start();
   $("exit").onclick=()=>location.reload();
   $("exit").textContent="Reiniciar demonstração";`
 ].join("\n");
 if(/<\/script/i.test(script))throw Error("unexpected script terminator");
 return read(dir+"index.html")
  .replace('<link rel="stylesheet" href="/review.css">','<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><style>'+read(dir+"review.css")+
   '.exercise{display:flex;align-items:center;gap:10px;background:#fff9eb;padding:10px 16px;margin-top:18px;border-left:4px solid #c5a059;font-size:14px}.exercise input{min-height:22px;width:20px;flex-shrink:0}#login{display:none}</style>')
  .replace('<script type="module" src="/start.mjs"></script>',"")
  .replace(/<form id="login">[\s\S]*?<\/form>/,'<label class="exercise"><input id="lost" type="checkbox">Simular perda da resposta para testar a consulta do comprovante</label><div hidden id="login"><input id="key" type="hidden"></div>')
  .replace("Dados fictícios. As decisões deste ensaio não publicam conteúdo.","Demonstração offline. As decisões são fictícias e desaparecem ao recarregar a página.")
  .replace("</body>",()=>'<script type="module">'+script+"</script></body>");
}
module.exports={exportReview};
if(require.main===module)process.stdout.write(exportReview());
