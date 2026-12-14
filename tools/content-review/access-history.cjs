"use strict";
// Offline comparison only. No SQL execution, repair or deployment capability.
const {createHash}=require("node:crypto");
const fs=require("node:fs"),path=require("node:path");
const baseline=require("./access-history-03g6b.json");
function compare(local,remote){
 const stop=()=>{throw Error("ACCESS_HISTORY_DIVERGED");};
 if(![local,remote].every(rows=>Array.isArray(rows)&&rows.length===baseline.length))stop();
 return baseline.map(({name,git,dev,sha256})=>{
  const a=local.find(x=>x.name===name),b=remote.find(x=>x.name===name);
  if(!a||!b||a.version!==git||b.version!==dev||a.sha256!==sha256||b.sha256!==sha256)stop();
  return {name,git,dev,action:"preserve"};
 });
}
function files(dir){
 return fs.readdirSync(dir).filter(f=>f.endsWith(".sql")).map(f=>{
  const [,version,name]=/^(\d{14})_(\w+)\.sql$/.exec(f)||[];
  const sql=fs.readFileSync(path.join(dir,f),"utf8").replaceAll("\r","").trim();
  return {name,version,sha256:createHash("sha256").update(sql).digest("hex")};
 });
}
module.exports={compare,files};
if(require.main===module){
 const audited=baseline.map(({dev:version,name,sha256})=>({version,name,sha256}));
 console.table(compare(files(process.argv[2]),audited));
}
