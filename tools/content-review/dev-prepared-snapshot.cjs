"use strict";
// Server-only immutable DEV snapshot. No GitHub writes or synthetic/production fallback.
const {createHash}=require("node:crypto"),{createCenter}=require("../admin-center/model.cjs");
const P=require("./institutional-read-plan.json"),{PATHS}=require("./expanded-gate.cjs");
const SHA=/^[a-f0-9]{64}$/,keys=["kind","repository","repositoryId","baseRevision","schema","environment","data","assets"];
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const fail=()=>{throw Error("DEV_SNAPSHOT_UNCONFIRMED");};
function seal({data,assets}){
 const center=createCenter({data,assets}),clean=center.snapshot(),allowed=center.assets();
 if(!exact(allowed,["members","domains","ic","news"]))fail();
 for(const a of Object.values(allowed))if(!Array.isArray(a)||!a.length||a.length>10000||new Set(a).size!==a.length||a.some(p=>typeof p!=="string"||!/^[a-z0-9_-]+\.png$/.test(p)))fail();
 for(const [rows,bucket] of [[clean.researchers,"members"],[clean.coordinators,"members"],[clean.emeriti,"members"],[clean.domains_info,"domains"],[clean.ic.coords,"ic"],[clean.ic.students,"ic"],[clean.news,"news"]])for(const row of rows){
  const value=row.photo??row.image;
  if(typeof value!=="string")fail();
  if(!/^https?:/i.test(value)&&!allowed[bucket].includes(value.trim().replace(/^(?:\.\/|img\/researchers\/)/,"").replace(/\?v=\d+$/,"")))fail();
 }
 const body={kind:"institutional-dev-prepared-snapshot-v1",repository:P.repository,repositoryId:P.repositoryId,baseRevision:P.revision,schema:"three-domains-v1",environment:"development",data:clean,assets:allowed};
 return {...body,snapshotDigest:hash(body)};
}
function openSnapshot({raw,expectedDigest}){
 try{
  if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>4*1024*1024||typeof expectedDigest!=="string"||!SHA.test(expectedDigest))fail();
  const s=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  if(!exact(s,[...keys,"snapshotDigest"])||s.snapshotDigest!==expectedDigest)fail();
  const body=Object.fromEntries(keys.map(k=>[k,s[k]]));
  if(hash(body)!==expectedDigest)fail();
  const rebuilt=seal({data:s.data,assets:s.assets});
  if(rebuilt.snapshotDigest!==expectedDigest||JSON.stringify(rebuilt)!==JSON.stringify({...body,snapshotDigest:s.snapshotDigest}))fail();
  const serialized=JSON.stringify(rebuilt);
  // No mutable data shared between requests.
  return Object.freeze({baseRevision:P.revision,snapshotDigest:expectedDigest,read:()=>JSON.parse(serialized)});
 }catch{fail();}
}
module.exports={seal,openSnapshot};
