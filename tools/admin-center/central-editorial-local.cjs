"use strict";
const {randomUUID}=require("node:crypto");
const paths=new Map([["data_news.json","Notícias"],["data_events.json","Eventos"]]);
const deny=()=>{throw Error("EDITORIAL_UNAVAILABLE");};
function createEditorial({mode,bearer,drafts,lifecycle,queue,decisions,baseline,readHead,assignment}){
  if(mode!=="local-test"||!["author","reviewer"].includes(bearer))deny();
  const author=bearer==="author",tickets=new Map();
  let pending=null;
  async function catalog(){
    tickets.clear();
    const items=[],seen=new Set();
    const push=(row,meta)=>{
      const ticket=randomUUID();
      tickets.set(ticket,row);
      items.push({ticket,version:row.version,category:paths.get(row.path),...meta});
    };
    const {submissions}=await queue.list({bearer});
    for(const q of submissions){
      if(q.relationship!==bearer||q.kind!=="editorial"||q.stale)continue;
      const v=await queue.inspect({bearer,id:q.id});
      const path=v.inspection?.path;
      if(v.status!=="found"||!paths.has(path)||(!author&&!await assignment(path)))continue;
      const d=await decisions.status({bearer,id:q.id});
      if(d.stale||!["decided","pending"].includes(d.status))continue;
      const status=d.status==="pending"?"pending":({approve:"approved",return:"returned",reject:"rejected"})[d.decision];
      const rows=JSON.parse(v.inspection.content);
      seen.add(q.draftId+"-"+q.version);
      push({...q,path,status},{status,caption:rows[0]?.title?.pt,saved:d.decidedAt||q.submittedAt});
    }
    if(author){
      const {drafts:all}=await lifecycle.catalog({bearer});
      for(const d of all){
        if(d.archived||d.stale||!paths.has(d.path)||seen.has(d.id+"-"+d.version))continue;
        push({...d,status:"draft"},{status:"draft",editable:true,saved:d.savedAt});
      }
    }
    return {items,editor:author};
  }
  async function draft(row){
    const d=await drafts.load({bearer,id:row.id});
    const h=await lifecycle.history({bearer,id:row.id});
    if(d.status!=="found"||h.status!=="found"||h.archived||h.stale||h.lifecycleRevision!==row.lifecycleRevision||
       d.version!==row.version||d.contentDigest!==row.contentDigest||h.versions[0]?.version!==row.version)deny();
    return JSON.parse(d.content);
  }
  return async cmd=>{
    const old=pending;pending=null;
    const exact=(...keys)=>keys.length===Object.keys(cmd).length&&keys.every(k=>Object.hasOwn(cmd,k));
    if(cmd.action==="logout"){tickets.clear();return {closed:true};}
    if(cmd.action==="list"&&exact("action"))return catalog();
    const row=tickets.get(cmd.ticket);
    if(author&&cmd.action==="edit"&&(exact("action","path")||exact("action","ticket"))){
      if(!row&&!paths.has(cmd.path)||row&&row.status!=="draft")deny();
      const path=row?.path||cmd.path;
      const rows=row?await draft(row):structuredClone(baseline(path));
      const challenge=randomUUID();
      pending={kind:"save",challenge,path,baseSha:row?.baseSha||await readHead(),row};
      return {challenge,rows,path,category:paths.get(path)};
    }
    if(author&&cmd.action==="save"&&exact("action","challenge","rows")&&old?.kind==="save"&&cmd.challenge===old.challenge){
      if(!Array.isArray(cmd.rows)||!cmd.rows.length)deny();
      if(old.row)await draft(old.row);
      const result=await drafts.save({bearer,id:old.row?.id||randomUUID(),expectedVersion:old.row?.version||0,
        path:old.path,baseSha:old.baseSha,content:JSON.stringify(cmd.rows)});
      if(result.status!=="saved"||result.stale)deny();
      return {status:"saved",version:result.version};
    }
    if(!row)deny();
    if(cmd.action==="inspect"&&exact("action","ticket")){
      const model={ticket:cmd.ticket,category:paths.get(row.path),version:row.version,status:row.status};
      if(row.status==="draft"&&author){
        model.rows=await draft(row);
        pending={kind:"submit",row,challenge:randomUUID()};
      }else{
        const v=await queue.inspect({bearer,id:row.id});
        if(v.status!=="found"||v.relationship!==bearer||v.contentDigest!==row.contentDigest||v.inspection.path!==row.path)deny();
        model.rows=JSON.parse(v.inspection.content);
        if(!author){
          const grant=await assignment(row.path);
          if(!grant)deny();
          const p=await decisions.preview({bearer,id:row.id});
          if(p.status==="ready")pending={kind:"decide",grant,row,challenge:randomUUID(),hash:p.evidenceHash};
        }
      }
      return {...model,challenge:pending?.challenge};
    }
    if(!old||cmd.confirm!==true||old.row!==row||cmd.challenge!==old.challenge||old.kind!==cmd.action)deny();
    if(author&&cmd.action==="submit"&&exact("action","ticket","challenge","confirm")){
      await draft(row);
      const result=await queue.submit({bearer,id:randomUUID(),kind:"editorial",draftId:row.id,version:row.version,
        lifecycleRevision:row.lifecycleRevision,baseSha:row.baseSha,contentDigest:row.contentDigest});
      if(result.status!=="submitted"||result.stale)deny();
      tickets.clear();return {status:"pending"};
    }
    if(!author&&cmd.action==="decide"&&exact("action","ticket","challenge","confirm","reason")){
      const decision=new Map([["verified_content","approve"],["changes_required","return"]]).get(cmd.reason);
      if(!decision||await assignment(row.path)!==old.grant)deny();
      const result=await decisions.decide({bearer,id:row.id,decisionId:randomUUID(),decision,
        reasonCode:cmd.reason,approvedEvidenceHash:old.hash});
      if(result.status!=="decided"||result.stale)deny();
      tickets.clear();return {status:decision==="approve"?"approved":"returned"};
    }
    deny();
  };
}
module.exports={createEditorial};
