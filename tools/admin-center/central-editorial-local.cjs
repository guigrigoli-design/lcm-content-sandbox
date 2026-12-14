"use strict";
const inclusions=require("./central-inclusions-local.cjs");
const {randomUUID}=require("node:crypto");
const {catalogs,validEdit}=require("../content-review/editorial-catalogs.cjs");
const paths=new Map([["data_news.json","Notícias"],["data_events.json","Eventos"]]);
for(const [file,[,label]] of Object.entries(catalogs))paths.set(file,label);
const deny=()=>{throw Error("EDITORIAL_UNAVAILABLE");};
function createEditorial({mode,bearer,drafts,lifecycle,queue,decisions,baseline,readHead,assignment,readSnapshot,accepts=()=>true,past=()=>false}){
  if(mode!=="local-test"||!["author","reviewer"].includes(bearer))deny();
  const author=bearer==="author",tickets=new Map();
  let pending=null;
  async function catalog(){
    tickets.clear();
    const items=[],seen=new Set();
    const push=(row,meta)=>{
      if(!accepts(row.path))return;
      if(past(row.path)){
        const outdated=row.status==="draft"||row.status==="pending"||row.correction;
        if(!author&&row.status==="pending")return;
        const ticket=author?randomUUID():undefined;
        const source=author&&outdated&&all.find(d=>d.id===(row.draftId||row.id)&&!d.archived&&!d.stale&&
          d.path===row.path&&d.version===row.version&&d.contentDigest===row.contentDigest&&d.lifecycleRevision===row.lifecycleRevision);
        if(ticket)tickets.set(ticket,{...row,previous:true,source});
        items.push({ticket,recoverable:!!source,version:row.version,category:paths.get(row.path),...meta,editable:false,historical:true,
          previous:true,status:outdated?"outdated":row.status,priorStatus:row.status});
        return;
      }
      const ticket=randomUUID();
      tickets.set(ticket,row);
      items.push({ticket,version:row.version,category:paths.get(row.path),...meta});
    };
    const all=author?(await lifecycle.catalog({bearer})).drafts:[];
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
      const correction=author&&status==="returned"&&all.find(d=>d.id===q.draftId&&d.version===q.version&&
        d.path===path&&!d.archived&&!d.stale&&d.contentDigest===q.contentDigest&&d.lifecycleRevision===q.lifecycleRevision);
      push({...q,path,status,correction},{status,editable:!!correction,caption:inclusions.caption(path,baseline(path),rows)||(typeof rows[0]?.title==="string"?rows[0].title:rows[0]?.title?.pt||rows[0]?.name),saved:d.decidedAt||q.submittedAt});
    }
    if(author){
      for(const d of all){
        if(d.archived||d.stale||!paths.has(d.path)||seen.has(d.id+"-"+d.version))continue;
        push({...d,status:"draft"},{status:"draft",editable:true,saved:d.savedAt});
      }
    }
    return {items,editor:author};
  }
  async function draft(row,strict=false){
    const d=await drafts.load({bearer,id:row.id});
    const h=await lifecycle.history({bearer,id:row.id});
    if(d.status!=="found"||h.status!=="found"||h.archived||h.stale||h.lifecycleRevision!==row.lifecycleRevision||
       d.version!==row.version||d.contentDigest!==row.contentDigest||h.versions[0]?.version!==row.version)deny();
    if(strict&&(d.id!==row.id||h.id!==row.id||d.baseSha!==row.baseSha||h.baseSha!==row.baseSha||
       d.path!==row.path||h.path!==row.path||h.versions[0].contentDigest!==row.contentDigest))deny();
    return JSON.parse(d.content);
  }
  return async (cmd,recovery)=>{
    const old=pending;pending=null;
    const exact=(...keys)=>keys.length===Object.keys(cmd).length&&keys.every(k=>Object.hasOwn(cmd,k));
    if(cmd.action==="logout"){tickets.clear();return {closed:true};}
    if(cmd.action==="list"&&exact("action"))return catalog();
    const row=tickets.get(cmd.ticket);
    if(row?.previous){
      if(!author||!exact("action","ticket"))deny();
      if(cmd.action==="recoverySource"&&row.source){
        const source=row.source;
        const rows=await draft(source,true);
        const submissions=(await queue.list({bearer})).submissions.filter(q=>q.kind==="editorial"&&
          q.relationship===bearer&&q.draftId===source.id&&q.version===source.version);
        if(row.status==="draft"){
          if(submissions.length)deny();
        }else{
          if(submissions.length!==1||submissions[0].id!==row.id||submissions[0].stale||
            submissions[0].contentDigest!==source.contentDigest||submissions[0].baseSha!==source.baseSha||
            submissions[0].lifecycleRevision!==source.lifecycleRevision)deny();
          const d=await decisions.status({bearer,id:row.id});
          if(d.stale||!(row.status==="pending"&&d.status==="pending"||
            row.status==="returned"&&d.status==="decided"&&d.decision==="return"))deny();
        }
        return {path:row.path,version:row.version,category:paths.get(row.path),original:baseline(row.path),draft:rows,
          origin:{id:source.id,version:source.version,baseSha:source.baseSha,contentDigest:source.contentDigest,
            lifecycleRevision:source.lifecycleRevision,status:row.status}};
      }
      if(cmd.action!=="inspect")deny();
      let rows;
      if(row.status==="draft")rows=await draft(row);
      else{
        const v=await queue.inspect({bearer,id:row.id});
        if(v.status!=="found"||v.relationship!==bearer||v.contentDigest!==row.contentDigest||
           v.inspection.path!==row.path||v.baseSha!==row.baseSha)deny();
        rows=JSON.parse(v.inspection.content);
      }
      return {previous:true,path:row.path,category:paths.get(row.path),version:row.version,rows};
    }
    if(author&&cmd.action==="edit"&&(exact("action","path")||exact("action","ticket"))){
      const source=row?.correction||row;
      if((!source&&!paths.has(cmd.path))||(row&&row.status!=="draft"&&!row.correction))deny();
      const path=source?.path||cmd.path;
      if(!accepts(path)||past(path))deny();
      const rows=source?await draft(source):structuredClone(baseline(path));
      const challenge=randomUUID();
      pending={kind:"save",challenge,path,before:structuredClone(rows),baseSha:source?.baseSha||await readHead(),row:source};
      const forms=readSnapshot?inclusions.forms(path,(await readSnapshot(pending.baseSha)).assets):[];
      return {challenge,rows,path,category:paths.get(path),forms};
    }
    if(author&&cmd.action==="save"&&(exact("action","challenge","rows")||exact("action","challenge","rows","additions"))&&old?.kind==="save"&&cmd.challenge===old.challenge){
      if(!validEdit(old.path,old.before,cmd.rows))deny();
      if(old.row)await draft(old.row);
      let rows=cmd.rows;
      if(Object.hasOwn(cmd,"additions")&&!readSnapshot)deny();
      if(readSnapshot){
        const snapshot=await readSnapshot(old.baseSha);
        if(snapshot?.sha!==old.baseSha||await readHead()!==old.baseSha)deny();
        try{
          rows=inclusions.build({path:old.path,previous:old.before,rows,
            additions:Object.hasOwn(cmd,"additions")?cmd.additions:[],snapshot});
          await inclusions.checkDrafts({path:old.path,base:baseline(old.path),rows,id:old.row?.id,
            sha:old.baseSha,lifecycle,drafts,bearer});
        }catch(err){
          const known=["STALE_DRAFT","DUPLICATE","TRANSFER_REQUIRED","INVALID_DATE","INVALID_YEAR","INVALID_YEAR_TYPE",
            "HTTPS_REQUIRED","LATTES_HTTPS_16_REQUIRED","HTTPS_LATTES_REQUIRED","PHOTO_NOT_APPROVED","IMAGE_NOT_APPROVED"];
          pending={...old,challenge:randomUUID()};
          return {status:"invalid",reason:known.includes(err.message)?err.message:"INVALID_FIELDS",challenge:pending.challenge};
        }
      }
      if(recovery&&old.row)deny();
      const result=await drafts.save({bearer,id:old.row?.id||randomUUID(),expectedVersion:old.row?.version||0,
        path:old.path,baseSha:old.baseSha,content:JSON.stringify(rows),...(recovery?{recovery}:{})});
      if(recovery&&result.status==="duplicate")return {status:"duplicate"};
      if(result.status!=="saved"||result.stale)deny();
      return {status:"saved",version:result.version};
    }
    if(!row)deny();
    if(cmd.action==="inspect"&&exact("action","ticket")){
      const model={ticket:cmd.ticket,path:row.path,category:paths.get(row.path),version:row.version,status:row.status};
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
      model.caption=inclusions.caption(row.path,baseline(row.path),model.rows);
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
