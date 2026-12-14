// Synthetic protocol for local interaction and browser fault injection. No external transports.
import {createReviewDesk} from "../../tools/admin-center/reviewer/desk.mjs";
export function fixture(){
 const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const lang=(pt,en,es)=>({pt,en,es});
 const news={title:lang("Laboratório abre inscrições para o ciclo de pesquisa","Applications open for the research cycle","Se abre la inscripción para el ciclo de investigación"),
  desc:lang("O novo ciclo reúne pesquisadores e alunos em grupos de estudo. As propostas devem indicar o tema, os objetivos e o cronograma das atividades.",
   "The new cycle brings researchers and students together in study groups. Proposals should describe the topic, objectives and schedule.",
   "El nuevo ciclo reúne a investigadores y estudiantes en grupos de estudio. Las propuestas deben indicar el tema, los objetivos y el cronograma."),
  image:"ciclo-pesquisa.png"};
 const event={id:1,active:true,day:"18",month:lang("Março","March","Marzo"),type:lang("Seminário","Seminar","Seminario"),
  title:lang("Seminário de métodos de pesquisa","Research methods seminar","Seminario de métodos de investigación"),
  desc:lang("Apresentação de projetos e debate sobre métodos de pesquisa.","Project presentations and a discussion of research methods.",
   "Presentación de proyectos y debate sobre métodos de investigación."),time:"14h",material_link:"programa.pdf"};
 const items=["Ciclo de pesquisa","Seminário de métodos","Boletim do laboratório","Encontro de pesquisadores","Programa de estudos"].map((title,i)=>({
  id:uid(i+1),mandate:uid(30+i),version:i===0?3:1,kind:i%2?"events":"news",title,expiresAt:Date.now()+(i===3?-60000:1800000),revoked:i===4}));
 const saved=new Map(),receipts=new Map(),actions=[];
 const state={items,saved,receipts,actions,lose:false,unavailable:false,hidden:false,news,event};
 const session={role:"reviewer",userId:uid(80),sessionId:uid(81),aal:"aal2",bearer:"synthetic",items};
 const writer={
  async inspect({id}){
   const row=items.find(x=>x.id===id);
   const content=id===uid(3)?[{...news,title:lang("Boletim de atividades","Activity bulletin","Boletín de actividades")}]:[row.kind==="news"?news:event];
   return {id,path:"data_"+row.kind+".json",version:row.version,content,binding:"a".repeat(64)};
  },
  async decide({id,mandate,attempt,decision,reasonCode}){
   if(receipts.has(id))throw Error("DUPLICATE");
   const r={id,decisionId:uid(100+receipts.size),decision,reasonCode,attempt};
   receipts.set(id,r);
   if(state.lose)throw Error("REVIEW_COMMIT_UNCONFIRMED");
   return r;
  }
 };
 const reader={async recover({id,attempt}){
  if(state.unavailable)throw Error("UNAVAILABLE");
  if(state.hidden||!receipts.has(id))return {state:"not_visible",mayRetry:false};
  const r=receipts.get(id);
  return r.attempt===attempt?{...r,state:"confirmed",mayRetry:false}:{state:"unmatched",mayRetry:false};
 }};
 state.config={mode:"local-test",authorize:async()=>session,writer,reader,checkpoints:saved};
 const desk=createReviewDesk(state.config);
 state.send=cmd=>{actions.push(cmd.action);return desk(cmd);};
 return state;
}
