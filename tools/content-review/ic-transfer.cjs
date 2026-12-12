"use strict";
// Joint admission proposal only. No filesystem, remote mutation or writer envelope.
const {createHash}=require("node:crypto"),{isDeepStrictEqual:same}=require("node:util");
const {verifyActor}=require("./gate.cjs"),{createCenter}=require("../admin-center/model.cjs");
const safety=require("../../js/content-safety.js");
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const copy=x=>JSON.parse(JSON.stringify(x)),hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const exact=(o,ks)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const normalizeName=s=>s.normalize("NFD").replace(/\p{M}/gu,"").trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR");
const cvId=s=>new URL(safety.lattes(s)).pathname.slice(1).replace(/^0+(?=\d)/,"");
function collision(a,b){return normalizeName(a.name)===normalizeName(b.name)||cvId(a.lattes)===cvId(b.lattes);}
function prepareTransfer({data,assets,index,domain_id,studentDigest,role,photo}){
 let center;try{center=createCenter({data,assets});}catch{fail("INVALID_BASELINE");}
 const snapshot=center.snapshot(),students=snapshot.ic.students;
 if(!Number.isSafeInteger(index)||index<0||index>=students.length)fail("UNKNOWN_STUDENT");
 if(!safety.DOMAIN_IDS.includes(domain_id))fail("DOMAIN_REQUIRED");
 const student=students[index];
 if(typeof studentDigest!=="string"||!DIGEST.test(studentDigest)||hash(student)!==studentDigest)fail("STUDENT_CHANGED");
 if(students.some((s,i)=>i!==index&&collision(s,student))||snapshot.researchers.some(s=>collision(s,student)))fail("DUPLICATE_IDENTITY");
 // Researcher schema does not carry biography or dates. Preserve original IC record in review evidence.
 if(!exact(role,["pt","en","es"])||typeof photo!=="string")fail("INVALID_RESEARCHER");
 const researcher={domain_id,name:student.name,role:copy(role),lattes:"https://lattes.cnpq.br/"+new URL(safety.lattes(student.lattes)).pathname.slice(1),photo};
 try{center.append("researchers",researcher);}catch{fail("INVALID_RESEARCHER");}
 const next=center.snapshot();
 next.ic.students=next.ic.students.filter((_,i)=>i!==index);
 try{createCenter({data:next,assets});}catch{fail("INVALID_TARGET");}
 const history={student:copy(student),sourceIndex:index,studentDigest,admittedResearcher:copy(researcher)};
 return {kind:"ic-admission-candidate-v1",requiresHumanReview:true,writeEnabled:false,atomicFilesRequired:true,history,proposedFiles:{"data_ic.json":next.ic,"data_researchers.json":next.researchers},changes:[{path:"data_ic.json",operation:"remove-admitted-student",index},{path:"data_researchers.json",operation:"append-researcher",index:snapshot.researchers.length}],counts:{studentsBefore:students.length,studentsAfter:next.ic.students.length,researchersBefore:snapshot.researchers.length,researchersAfter:next.researchers.length}};
}
function createTransferGate({verifySession,readSnapshot,readHead}){
 if(![verifySession,readSnapshot,readHead].every(x=>typeof x==="function"))throw Error("Trusted adapters required");
 return Object.freeze({async prepare({bearer,raw}){
  if(typeof bearer!=="string"||!bearer||bearer.length>16384)fail("FORBIDDEN");
  const who=verifyActor(await verifySession(bearer));
  if(typeof raw!=="string"||Buffer.byteLength(raw)>32768)fail("INVALID_ENVELOPE");
  let e;try{e=JSON.parse(raw);}catch{fail("INVALID_ENVELOPE");}
  if(!exact(e,["baseSha","index","studentDigest","domain_id","role","photo"])||typeof e.baseSha!=="string"||!SHA.test(e.baseSha))fail("INVALID_ENVELOPE");
  if(await readHead()!==e.baseSha)fail("STALE_BASE");
  const snap=await readSnapshot(e.baseSha);if(!snap||snap.sha!==e.baseSha)fail("STALE_BASE");
  const candidate=prepareTransfer({...e,data:snap.data,assets:snap.assets});
  if(!same(who,verifyActor(await verifySession(bearer))))fail("FORBIDDEN");
  if(await readHead()!==e.baseSha)fail("STALE_BASE");
  const result={...candidate,repository:"guigrigoli-design/lcm-content-sandbox",baseSha:e.baseSha,actorId:who.userId};
  return {...result,digest:hash(result)};
 }});
}
module.exports={prepareTransfer,createTransferGate,studentFingerprint:hash};
