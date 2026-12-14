"use strict";
const {createEditorial}=require("./central-editorial-local.cjs");
const {files}=require("../content-review/admission-journal-local.cjs");
const paired=path=>files.includes(path);
const deny=()=>{throw Error("EDITORIAL_UNAVAILABLE");};

function indicators(snapshot,items,migrations){
  const {ic,researchers}=snapshot.data;
  const domains=[1,2,3].map(id=>researchers.filter(r=>r.domain_id===id).length);
  if(domains.reduce((n,v)=>n+v,0)!==researchers.length||
     ic.students.some(s=>Object.hasOwn(s,"domain_id")))deny();
  return {students:ic.students.length,researchers:researchers.length,domains,migrations,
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
  return async cmd=>{
    if(closed)deny();
    if(cmd.action==="logout"){
      closed=true;owners.clear();pending=null;editors=[];generation=null;return {closed:true};
    }
    const state=projection();
    if(state!==generation){
      const previous=pending;
      reset(state);
      if(cmd.action==="save"&&previous?.challenge===cmd.challenge&&previous)return {status:"outdated"};
      if(cmd.action!=="list"&&!(cmd.action==="edit"&&cmd.path))deny();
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
      if(projection()!==state)deny();
      return {items,editor:author,...(author?{totals:indicators(state.snapshot,items,state.history.length)}:{})};
    }
    const editor=cmd.action==="save"?old?.editor:
      cmd.action==="edit"&&cmd.path?(paired(cmd.path)?editors.at(-1):editors[0]):owners.get(cmd.ticket);
    if(!editor)deny();
    if(["save","submit","decide"].includes(cmd.action)&&
      (!old||old.editor!==editor||old.challenge!==cmd.challenge))deny();
    const result=await editor(cmd);
    if(projection()!==state)deny();
    if(result.challenge)pending={editor,challenge:result.challenge};
    return result;
  };
}
module.exports={createProjectedEditor,indicators};
