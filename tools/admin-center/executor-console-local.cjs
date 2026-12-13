"use strict";
// Server-side local test console. Only proposals explicitly assigned by the trusted harness.
const {randomUUID,createHash}=require("node:crypto");
const {isDeepStrictEqual:same}=require("node:util");
const fail=code=>{throw Error(code);};
const fields={title:"Título",desc:"Descrição",image:"Imagem",day:"Dia",month:"Mês",type:"Tipo",
  active:"Ativo",time:"Horário",material_link:"Material",id:"Código"};
function changes(before,after) {
  const result=[];
  const show=v=>v==null?"—":typeof v==="boolean"?(v?"Sim":"Não"):String(v);
  for(let i=0;i<Math.max(before.length,after.length);i++) {
    const a=before[i]||{},b=after[i]||{};
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])) {
      if(same(a[key],b[key]))continue;
      const langs=typeof (b[key]??a[key])==="object"?["pt","en","es"]:[null];
      for(const lang of langs) {
        const left=lang?a[key]?.[lang]:a[key],right=lang?b[key]?.[lang]:b[key];
        if(left!==right)result.push({field:(i+1)+" · "+(fields[key]||key)+(lang?" · "+lang.toUpperCase():""),
          before:show(left),after:show(right)});
      }
    }
  }
  return result;
}
function createExecutorConsole({mode,sim,bearer,assigned,baseline,labels}) {
  if(mode!=="local-test" || !Array.isArray(assigned) || new Set(assigned).size!==assigned.length ||
      assigned.length>100 || typeof baseline!=="function" || typeof labels!=="function")fail("LOCAL_ONLY");
  const tickets=new Map(assigned.map(id=>[randomUUID(),id]));
  let inspection=null,busy=false,closed=false;
  async function view(ticket) {
    const id=tickets.get(ticket);
    if(!id || closed)fail("UNAVAILABLE");
    const {grant:g,status,stages,rows,reason}=await sim.executorView({id,bearer});
    const original=await baseline(g.path,g.baseSha);
    if(!Array.isArray(original)) fail("STALE_BASE");
    const diff=changes(original,rows);
    const proof=createHash("sha256").update(JSON.stringify([g,original])).digest("hex");
    return {proof,grant:g,model:{ticket,category:g.path==="data_news.json"?"Notícias":"Eventos",
      version:g.review.version,revision:g.review.lifecycleRevision,author:labels(g.authorId),
      reviewer:labels(g.reviewerId),base:g.baseSha.slice(0,12),status,stages,diff,reason,
      available:status==="missing" && diff.length>0}};
  }
  return async function dispatch(command) {
    if(closed || busy || !command || typeof command!=="object")fail("UNAVAILABLE");
    busy=true;
    const old=inspection;inspection=null;
    const exact=keys=>same(Object.keys(command).sort(),keys.sort());
    try {
      const {action,ticket}=command;
      if(action==="logout" && exact(["action"])) {closed=true;tickets.clear();return {closed:true};}
      if(action==="list" && exact(["action"])) {
        const items=[];
        for(const key of tickets.keys()) {
          try {
            const {model:m}=await view(key);
            items.push({ticket:key,category:m.category,version:m.version,status:m.status,available:m.available,steps:m.stages.length,reason:m.reason});
          } catch {items.push({ticket:key,status:"blocked",available:false});}
        }
        return {items};
      }
      if(action==="inspect" && exact(["action","ticket"])) {
        const {model,proof}=await view(ticket);
        if(model.available)inspection={ticket,proof,challenge:randomUUID()};
        return {...model,challenge:inspection?.challenge??null};
      }
      if(action!=="simulate" || !exact(["action","ticket","challenge","confirm"]) ||
         command.confirm!==true || !old || old.ticket!==ticket || old.challenge!==command.challenge)
        fail("CONFIRMATION_REQUIRED");
      const {model,proof,grant}=await view(ticket);
      if(!model.available || old.proof!==proof)fail("STALE_BASE");
      const id=tickets.get(ticket);
      const result=await sim.simulate({id,bearer,digest:grant.digest},grant);
      if(result.kind!=="simulation-only" || result.published!==false)fail("UNAVAILABLE");
      return (await view(ticket)).model;
    } finally {busy=false;}
  };
}
module.exports={createExecutorConsole};
