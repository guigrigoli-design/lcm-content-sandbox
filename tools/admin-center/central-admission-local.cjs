"use strict";
const {randomUUID}=require("node:crypto");
const {studentFingerprint}=require("../content-review/ic-transfer.cjs");
const category="Migração de aluno para pesquisador";
const deny=()=>{throw Error("ADMISSION_UNAVAILABLE");};
const exact=(o,...keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&
  keys.length===Object.keys(o).length&&keys.every(k=>Object.hasOwn(o,k));

function createAdmission({mode,bearer,drafts,lifecycle,queue,decisions,readHead,readSnapshot,assignment,sequence}){
  if(mode!=="local-test"||!["author","reviewer"].includes(bearer))deny();
  const author=bearer==="author",tickets=new Map();
  let pending;
  function clear(){pending=null;tickets.clear();}
  async function grant(){
    const ic=await assignment("data_ic.json"),members=await assignment("data_researchers.json");
    return ic&&members?JSON.stringify([ic,members]):null;
  }
  async function snapshot(sha){
    const s=await readSnapshot(sha);
    if(s.sha!==sha||await readHead()!==sha)deny();
    return s;
  }
  async function current(){
    const baseSha=await readHead(),rows=[],locked=new Set(),seen=new Set();
    const all=author?(await lifecycle.catalog({bearer})).drafts.filter(d=>!d.archived&&!d.stale):[];
    const grants=author?null:await grant();
    if(author||grants){
      for(const q of (await queue.list({bearer})).submissions){
        if(q.kind!=="admission"||q.relationship!==bearer||q.stale)continue;
        const v=await queue.inspect({bearer,id:q.id}),d=await decisions.status({bearer,id:q.id});
        if(v.status!=="found"||v.relationship!==bearer||v.kind!=="admission"||v.contentDigest!==q.contentDigest||
          d.stale||!["pending","decided"].includes(d.status)||q.baseSha!==baseSha)deny();
        const status=d.status==="pending"?"pending":({approve:"approved",return:"returned",reject:"rejected"})[d.decision];
        const {studentDigest,proposal}=v.inspection;
        if(["pending","approved"].includes(status))locked.add(studentDigest);
        seen.add(q.draftId+"-"+q.version);
        rows.push({...q,studentDigest,status,proposal,saved:d.decidedAt||q.submittedAt});
      }
    }
    for(const d of all){
      if(d.baseSha!==baseSha)deny();
      if(!seen.has(d.id+"-"+d.version))rows.push({...d,status:"draft",saved:d.savedAt});
    }
    if(await readHead()!==baseSha||(!author&&grants!==await grant()))deny();
    return {rows,all,locked,baseSha};
  }
  function source(row,state){
    if(!author||state.locked.has(row.studentDigest)||!["draft","returned"].includes(row.status))return;
    return state.all.find(d=>d.id===(row.draftId||row.id)&&d.version===row.version&&
      d.lifecycleRevision===row.lifecycleRevision&&d.contentDigest===row.contentDigest&&d.studentDigest===row.studentDigest);
  }
  function ticket(row){const id=randomUUID();tickets.set(id,row);return id;}
  async function list(){
    clear();
    const state=await current(),{rows,all,locked,baseSha}=state;
    const s=author?await snapshot(baseSha):null;
    const students=(s?.data.ic.students||[]).map((student,index)=>({student,index,studentDigest:studentFingerprint(student),baseSha}));
    const items=rows.map(row=>{
      const student=row.proposal?.history.student||students.find(x=>x.studentDigest===row.studentDigest)?.student;
      if(!student)deny();
      return {ticket:ticket(row),category,caption:student.name,version:row.version,status:row.status,
        saved:row.saved,editable:!!source(row,state)};
    });
    const suggestions=author&&sequence?.snapshot.sha===baseSha?sequence.suggestions:[];
    if(author&&sequence?.snapshot.sha===baseSha){
      for(const x of sequence.history)items.push({...x,category,historical:true});
      for(const x of suggestions.filter(x=>x.conflict))items.push({category,caption:x.caption,status:"conflict",conflict:x.conflict,historical:true});
    }
    const candidates=students.filter(x=>!locked.has(x.studentDigest)&&!all.some(d=>d.studentDigest===x.studentDigest))
      .map(x=>{
        const prior=suggestions.find(s=>s.studentDigest===x.studentDigest);
        if(prior?.conflict)return null;
        return {ticket:ticket({...x,seed:prior?.input}),name:x.student.name,recheck:!!prior};
      }).filter(Boolean);
    return {items,candidates};
  }
  async function load(row){
    const v=await drafts.load({bearer,id:row.id});
    if(v.status!=="found"||v.version!==row.version||v.contentDigest!==row.contentDigest||
      v.studentDigest!==row.studentDigest||v.baseSha!==row.baseSha)deny();
    return v;
  }
  async function handle(cmd){
    const old=pending;pending=null;
    if(cmd.action==="list"&&exact(cmd,"action"))return list();
    const row=tickets.get(cmd.ticket);
    if(!row)deny();
    const state=await current();
    if(row.baseSha!==state.baseSha)deny();
    const live=state.rows.find(x=>x.id===row.id&&x.status===row.status&&x.version===row.version&&
      x.lifecycleRevision===row.lifecycleRevision&&x.contentDigest===row.contentDigest);
    if(row.id&&!live)deny();
    const draft=live&&source(live,state);
    if(author&&["edit","save"].includes(cmd.action)){
      if(row.id?!draft:state.locked.has(row.studentDigest)||state.all.some(d=>d.studentDigest===row.studentDigest))deny();
      const s=await snapshot(row.baseSha);
      const previous=draft?await load(draft):null;
      const index=previous?.input.index??row.index,student=s.data.ic.students[index];
      if(!student||studentFingerprint(student)!==row.studentDigest)deny();
      if(cmd.action==="edit"&&exact(cmd,"action","ticket")){
        pending={row,kind:"save",challenge:randomUUID()};
        const {role,photo,domain_id}=previous?.input||row.seed||{};
        return {student,photos:s.assets.members,role,photo,domain_id,recheck:!!row.seed,challenge:pending.challenge};
      }
      if(!exact(cmd,"action","ticket","challenge","role","domain_id","photo")||old?.kind!=="save"||
        old.row!==row||cmd.challenge!==old.challenge)deny();
      const {domain_id,role,photo}=cmd;
      if(![1,2,3].includes(domain_id)||!s.assets.members.includes(photo)||!exact(role,"pt","en","es")||
        !Object.values(role).every(t=>typeof t==="string"&&t.trim()&&t.length<=300))deny();
      const input={index,studentDigest:row.studentDigest,domain_id,role,photo};
      try{
        const v=await drafts.save({bearer,id:draft?.id||randomUUID(),expectedVersion:draft?.version||0,baseSha:row.baseSha,input});
        if(v.status!=="saved"||v.stale)deny();
        clear();return {status:"saved",version:v.version};
      }catch(e){
        if(!["DUPLICATE_IDENTITY","INVALID_RESEARCHER"].includes(e.message))throw e;
        pending={...old,challenge:randomUUID()};
        return {status:"invalid",reason:e.message,challenge:pending.challenge};
      }
    }
    if(!live)deny();
    if(cmd.action==="inspect"&&exact(cmd,"action","ticket")){
      const proposal=live.proposal||(await load(live)).proposal;
      if(proposal.atomicFilesRequired!==true||proposal.admissionEffective!==false)deny();
      if(draft&&live.status==="draft")pending={row,kind:"submit",challenge:randomUUID()};
      if(!author){
        const grants=await grant();
        if(!grants||row.status!=="pending")deny();
        const p=await decisions.preview({bearer,id:row.id});
        if(p.status!=="ready"||p.contentDigest!==row.contentDigest)deny();
        pending={row,kind:"decide",challenge:randomUUID(),grants,hash:p.evidenceHash};
      }
      const {student,admittedResearcher}=proposal.history;
      return {ticket:cmd.ticket,category,version:row.version,student,admittedResearcher,counts:proposal.counts,challenge:pending?.challenge};
    }
    if(!old||old.row!==row||cmd.confirm!==true||old.kind!==cmd.action||cmd.challenge!==old.challenge)deny();
    if(author&&draft&&cmd.action==="submit"&&exact(cmd,"action","ticket","challenge","confirm")){
      await load(draft);
      const v=await queue.submit({bearer,id:randomUUID(),kind:"admission",draftId:draft.id,version:draft.version,
        lifecycleRevision:draft.lifecycleRevision,baseSha:draft.baseSha,contentDigest:draft.contentDigest});
      if(v.status!=="submitted"||v.stale)deny();
      clear();return {status:"pending"};
    }
    if(!author&&cmd.action==="decide"&&exact(cmd,"action","ticket","challenge","confirm","reason")){
      const decision=new Map([["verified_content","approve"],["changes_required","return"]]).get(cmd.reason);
      if(!decision||await grant()!==old.grants)deny();
      const v=await decisions.decide({bearer,id:row.id,decisionId:randomUUID(),decision,reasonCode:cmd.reason,approvedEvidenceHash:old.hash});
      if(v.status!=="decided"||v.stale)deny();
      clear();return {status:decision==="approve"?"approved":"returned"};
    }
    deny();
  }
  return {handle,clear};
}
module.exports={createAdmission};
