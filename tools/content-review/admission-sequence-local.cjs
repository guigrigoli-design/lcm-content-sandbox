"use strict";
const {isDeepStrictEqual:same}=require("node:util");
const {openJournal,hash,files}=require("./admission-journal-local.cjs");
const {prepareTransfer,studentFingerprint}=require("./ic-transfer.cjs");
const fail=code=>{throw Error(code);};

function revalidate(snapshot,input){
  const students=snapshot.data.ic.students;
  const index=students.findIndex(s=>studentFingerprint(s)===input.studentDigest);
  if(index<0)return {conflict:"STUDENT_CHANGED"};
  const next={...input,index};
  try{
    prepareTransfer({...next,data:snapshot.data,assets:snapshot.assets});
    return {input:next};
  }catch(e){
    if(["DUPLICATE_IDENTITY","INVALID_RESEARCHER"].includes(e.message))return {conflict:e.message};
    throw e;
  }
}

// Historical readers are pinned to each parent revision and have no mutation
// methods. The live queue receives only the reconstructed tip, never a parent.
async function restoreSequence({mode,directory,initial,load}){
  if(mode!=="local-test"||initial?.stage!=="local-rehearsal"||initial.schema!=="three-domains-v1"||
    !/^[a-f0-9]{40}$/.test(initial.sha)||typeof load!=="function")fail("LOCAL_ONLY");
  const journal=openJournal(directory);
  try{
    const links=journal.chain(initial.sha),history=[],prior=new Map(),completed=new Set();
    let snapshot=structuredClone(initial);
    for(const link of links){
      if(link.baseline!==hash([snapshot.data,snapshot.assets]))fail("BASE_CHANGED");
      const records=await load(structuredClone(snapshot));
      const matches=records.filter(x=>hash(x.id)===link.source);
      if(matches.length!==1)fail("SOURCE_UNAVAILABLE");
      const row=matches[0];
      if(row.status!=="approved"||row.evidenceHash!==link.evidence||row.baseSha!==snapshot.sha)fail("INVALID_APPROVAL");
      const candidate=prepareTransfer({...row.input,data:snapshot.data,assets:snapshot.assets});
      const pair=candidate.proposedFiles;
      if(!same(files.map(k=>hash(pair[k])),link.prints)||!same(pair,row.proposedFiles))fail("INVALID_PAIR");
      const {studentDigest,student}=candidate.history;
      if(completed.has(studentDigest))fail("DUPLICATE_IDENTITY");
      completed.add(studentDigest);
      history.push({caption:student.name,version:row.version,saved:row.saved,status:"projected"});
      for(const entry of records){
        if(!["approved","pending"].includes(entry.status)||entry.baseSha!==snapshot.sha||
          completed.has(entry.input.studentDigest))continue;
        const key=entry.input.studentDigest;
        const duplicate=prior.get(key)?.baseSha===entry.baseSha;
        prior.set(key,duplicate?{...entry,ambiguous:true}:entry);
      }
      snapshot={...snapshot,sha:link.child,data:{...snapshot.data,ic:pair[files[0]],researchers:pair[files[1]]}};
    }
    const suggestions=[];
    for(const [digest,entry] of prior){
      if(completed.has(digest))continue;
      const result=entry.ambiguous?{conflict:"MULTIPLE_PROPOSALS"}:revalidate(snapshot,entry.input);
      suggestions.push({studentDigest:digest,caption:entry.name,...result});
    }
    if(!same(links,journal.chain(initial.sha)))fail("STALE_BASE");
    return {snapshot,history,suggestions};
  }finally{journal.close();}
}
module.exports={restoreSequence,revalidate};
