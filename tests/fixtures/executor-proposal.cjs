"use strict";
const assert=require("node:assert/strict"),{createHash,randomUUID}=require("node:crypto");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {harness}=require("./editorial-simulation.cjs");
const hash=x=>createHash("sha256").update(x).digest("hex");
function setup(t,type="news",demo=false) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"simulation-contract-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const f=harness(dir,async(sql,args)=>{
    assert.ok(sql.startsWith("select ") && !sql.includes(";"));
    if(f.other && args[4]===f.other.id){
      const {q,history,decision}=f.other;
      assert.deepEqual(args,[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId,q.id]);
      return {rows:[structuredClone({q,history,decision})]};
    }
    assert.deepEqual(args,[author.userId,author.sessionId,reviewer.userId,reviewer.sessionId,id]);
    f.onRead?.();
    return {rows:[structuredClone({q,history,decision})]};
  });
  const {author,reviewer}=f.actors,id=randomUUID(),draftId=randomUUID(),baseSha=f.head;
  const lang={pt:"Texto",en:"Text",es:"Texto"};
  const title=demo?{pt:"Seminário de pesquisa · inscrições abertas",en:"Research seminar · registration open",es:"Seminario de investigación · inscripciones abiertas"}:lang;
  const desc=demo?{pt:"Inscrições até 18 de maio. Atividade fictícia para teste da central.",en:"Register by May 18.",es:"Inscripciones hasta el 18 de mayo."}:lang;
  const content=JSON.stringify([type==="news"?{title,desc,image:"sandbox-fixture.png"}:
    {id:1,active:true,day:"15",month:lang,type:lang,title:lang,desc:lang,time:"10:00",material_link:"https://example.invalid/sandbox"}]);
  const contentDigest=hash(content),file="data_"+type+".json";
  const q={status:"found",id,kind:"editorial",relationship:"author",draftId,version:2,lifecycleRevision:4,
    reviewerId:reviewer.userId,contentDigest,baseSha,payload:{status:"found",id:draftId,version:2,
      baseSha,contentDigest,content,path:file}};
  const history={status:"found",id:draftId,archived:false,path:file,baseSha,lifecycleRevision:4,versions:[{version:2,contentDigest}]};
  const evidenceHash=hash(["lcm-review-decision-v1",id,"editorial",draftId,2,4,baseSha,contentDigest,reviewer.userId].join("|"));
  const decision={status:"decided",decisionId:randomUUID(),id,reviewerId:reviewer.userId,baseSha,
    decision:"approve",reasonCode:"verified_content",evidenceHash};
  const sim=f.open();t.after(()=>sim.close());
  const preview=()=>sim.preview({id,bearer:"reviewer"});
  return Object.assign(f,{dir,q,history,decision,sim,preview,id});
}
async function pair(t,demo=false,pendingNews=false){
  const f=setup(t,"news",demo);
  f.other=setup(t,"events");
  const plans=[];
  for(const {id} of [f,f.other]){
    const plan=await f.sim.preview({id,bearer:"reviewer"});
    await f.appoint(f.sim,plan.path);
    if(!pendingNews||id!==f.id)await f.sim.governance.confirmApproval({id,digest:plan.digest,bearer:"reviewer"});
    f.permissions.set(id,plan);
    plans.push(plan);
  }
  const news=JSON.parse(f.q.payload.content),events=JSON.parse(f.other.q.payload.content);
  news[0].title={pt:"Seminário de pesquisa",en:"Research seminar",es:"Seminario de investigación"};
  news[0].desc.pt="Inscrições até 12 de maio. Atividade fictícia para teste da central.";
  events[0].time="11:00";events[0].active=false;
  const config={mode:"local-test",sim:f.sim,bearer:"executor",assigned:[f.id,f.other.id],
    baseline:(file,sha)=>sha===f.head?({"data_news.json":news,"data_events.json":events})[file]:null,
    labels:id=>id===f.actors.author.userId?"Autor de teste":id===f.actors.reviewer.userId?"Revisor de teste":"Identidade restrita"};
  return {f,plans,config};
}
module.exports={setup,pair};
