"use strict";
const {randomUUID}=require("node:crypto");
const {compare}=require("./draft-recovery-local.cjs");
const {createEditorial}=require("./central-editorial-local.cjs");
const {createCenter}=require("./model.cjs");
const {files}=require("../content-review/admission-journal-local.cjs");
const paired=path=>files.includes(path);
const deny=()=>{throw Error("EDITORIAL_UNAVAILABLE");};

function indicators(snapshot,items,migrations){
  const {counts,domains:groups}=createCenter({data:snapshot.data,assets:snapshot.assets}).inventory();
  const domains=[1,2,3].map(id=>groups.find(g=>g.id===id)?.researchers);
  if(domains.reduce((n,v)=>n+v,0)!==counts.researchers||
     snapshot.data.ic.students.some(s=>Object.hasOwn(s,"domain_id")))deny();
  return {students:counts.students,researchers:counts.researchers,domains,migrations,
    outdated:items.filter(x=>x.status==="outdated").length};
}

// One request sees one verified sequence. Each historical reader validates
// against its own snapshot. Only the tip can change the two linked catalogues.
function createProjectedEditor({mode,bearer,projection,services,assignment}){
  if(mode!=="local-test"||!["author","reviewer"].includes(bearer))deny();
  const author=bearer==="author",owners=new Map();
  let generation,editors=[],pending,closed=false;
  function reset(state){
    const {snapshot,parents}=state;
    const versions=[...parents,snapshot];
    if(versions.length!==state.history.length+1||new Set(versions.map(s=>s.sha)).size!==versions.length)deny();
    editors=versions.map((s,i)=>createEditorial({
      ...services(s),mode,bearer,assignment,
      accepts:path=>i===0||paired(path),
      past:path=>s.sha!==snapshot.sha&&paired(path)
    }));
    generation=state;owners.clear();pending=null;
  }
  return async (cmd,history=false)=>{
    if(closed)deny();
    if(cmd.action==="logout"){
      closed=true;owners.clear();pending=null;editors=[];generation=null;return {closed:true};
    }
    const state=projection();
    if(state!==generation){
      const previous=pending;
      const root=generation?.parents[0]||generation?.snapshot;
      reset(state);
      if(cmd.action==="save"&&previous&&previous.challenge===cmd.challenge){
        if(!previous.path||paired(previous.path)||root.sha!==(state.parents[0]||state.snapshot).sha)return {status:"outdated"};
        pending=previous;
      }else if(cmd.action!=="list"&&!(cmd.action==="edit"&&cmd.path))deny();
    }
    const old=pending;pending=null;
    if(cmd.action==="list"){
      owners.clear();
      const items=[];
      for(const editor of editors){
        const group=await editor(cmd);
        for(const row of group.items){
          if(row.ticket)owners.set(row.ticket,editor);
          items.push(row);
        }
      }
      const trace=author&&history?await services(state.snapshot).drafts.recoveryHistory({bearer}):null;
      if(projection()!==state)deny();
      return {items,editor:author,...(trace?{trace}:{}),...(author?{totals:indicators(state.snapshot,items,state.history.length)}:{})};
    }
    if(cmd.action==="recoverySource")deny();
    if(cmd.action==="compare"||cmd.action==="recover"){
      const editor=owners.get(cmd.ticket),saving=cmd.action==="recover";
      const keys=saving?["action","ticket","challenge","choices","confirm"]:["action","ticket"];
      if(!author||!editor||editor===editors.at(-1)||Object.keys(cmd).length!==keys.length||
        !keys.every(k=>Object.hasOwn(cmd,k)))deny();
      if(saving&&(!old?.recovery||cmd.confirm!==true||cmd.ticket!==old.ticket||cmd.challenge!==old.challenge))deny();
      const source=await editor({action:"recoverySource",ticket:cmd.ticket});
      if(!paired(source.path)||projection()!==state)deny();
      const plan=compare({...source,snapshot:state.snapshot});
      if(!saving){
        pending={recovery:true,challenge:randomUUID(),ticket:cmd.ticket,digest:plan.digest};
        return {category:source.category,version:source.version,changes:plan.changes,challenge:pending.challenge};
      }
      if(plan.digest!==old.digest)deny();
      const {rows,additions,selections}=plan.select(cmd.choices);
      const live=editors.at(-1);
      const edit=await live({action:"edit",path:source.path});
      if(projection()!==state)deny();
      const result=await live({action:"save",challenge:edit.challenge,rows,additions},
        {...source.origin,comparison:plan.digest,selections});
      if(projection()!==state)deny();
      if(result.status==="duplicate"){
        owners.clear();
        return {status:"duplicate"};
      }
      if(result.status==="invalid"){
        pending={...old,challenge:randomUUID()};
        return {status:"invalid",challenge:pending.challenge,reason:result.reason};
      }
      if(result.status!=="saved"||result.version!==1)deny();
      owners.clear();
      return {status:"saved",version:1};
    }
    const editor=cmd.action==="save"?old?.editor:
      cmd.action==="edit"&&cmd.path?(paired(cmd.path)?editors.at(-1):editors[0]):owners.get(cmd.ticket);
    if(!editor)deny();
    if(["save","submit","decide"].includes(cmd.action)&&
      (!old||old.editor!==editor||old.challenge!==cmd.challenge))deny();
    const result=await editor(cmd);
    if(projection()!==state)deny();
    if(result.challenge)pending={editor,challenge:result.challenge,path:result.path||old?.path};
    return result;
  };
}
module.exports={createProjectedEditor,indicators};
