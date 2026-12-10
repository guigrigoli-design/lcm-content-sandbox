"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {createSnapshotReader}=require("../tools/content-review/github-snapshot.cjs"),{PATHS}=require("../tools/content-review/expanded-gate.cjs"),{REPO,REPO_ID}=require("../tools/content-review/expanded-boundary.cjs"),fixture=require("../tools/admin-center/fixtures.js");
const sha="a".repeat(40),treeSha="b".repeat(40),api="https://api.github.com/repos/"+REPO;
function setup(change=()=>{}){
 const png=[...new Set([...Object.values(fixture.assets).flat(),...fixture.data.researchers.map(x=>x.photo),...fixture.data.coordinators.map(x=>x.photo),...fixture.data.emeriti.map(x=>x.photo),...fixture.data.ic.coords.map(x=>x.photo),...fixture.data.ic.students.map(x=>x.photo),...fixture.data.domains_info.map(x=>x.image),...fixture.data.news.map(x=>x.image)].map(x=>x.trim().replace(/^(?:\.\/|img\/researchers\/)/,"").replace(/\?v=\d+$/,"")).filter(x=>/^[a-z0-9_-]+\.png$/.test(x)))];
 const files=new Map(),entries=[];
 for(const [p,v] of [...Object.entries(PATHS).map(([p,k])=>[p,fixture.data[k]]),["scripts/public-assets.json",png]]){
  const b=Buffer.from(JSON.stringify(v)),hash=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");files.set(p,{path:p,type:"file",encoding:"base64",sha:hash,size:b.length,content:b.toString("base64")});entries.push({path:p,type:"blob",mode:"100644",sha:hash});
 }
 for(const p of png)entries.push({path:p,type:"blob",mode:"100644",sha:"c".repeat(40)});
 const calls=[];let heads=0;
 const request=async(url,opt)=>{
  assert.equal(opt.method,"GET");assert.equal(opt.redirect,"error");assert.ok(url.startsWith(api));
  const route=url.slice(api.length);calls.push(route);
  let data=route===""?{id:REPO_ID,full_name:REPO,default_branch:"main"}:route==="/git/ref/heads/main"?{ref:"refs/heads/main",object:{type:"commit",sha},n:++heads}:route==="/git/commits/"+sha?{sha,tree:{sha:treeSha}}:route==="/git/trees/"+treeSha+"?recursive=1"?{sha:treeSha,truncated:false,tree:entries}:route.startsWith("/contents/")?files.get(route.slice(10).split("?")[0]):null;
  assert.ok(data);data=JSON.parse(JSON.stringify(data));change(route,data);return new Response(JSON.stringify(data));
 };
 return {reader:createSnapshotReader({request,token:"ghs_synthetic_token_12345"}),calls};
}
test("snapshot reads all ten files and manifest at one immutable revision",async()=>{const {reader,calls}=setup();const s=await reader.readSnapshot(sha);assert.deepEqual(s.data,fixture.data);assert.equal(s.sha,sha);assert.equal(calls.filter(x=>x.startsWith("/contents/")).length,11);assert.ok(calls.filter(x=>x.startsWith("/contents/")).every(x=>x.endsWith("?ref="+sha)));});
test("wrong repository identity prevents reading content",async()=>{const {reader,calls}=setup((r,d)=>{if(!r)d.id=123;});await assert.rejects(reader.readSnapshot(sha),/SNAPSHOT_UNCONFIRMED/);assert.deepEqual(calls,[""]);});
test("drift before and after snapshot rejected",async()=>{for(const n of [1,2]){const {reader}=setup((r,d)=>{if(d.n===n)d.object.sha="d".repeat(40);});await assert.rejects(reader.readSnapshot(sha));}});
test("corrupted bytes and mismatched tree entry rejected",async()=>{for(const change of [(r,d)=>{if(r.startsWith("/contents/data_intro"))d.content=Buffer.from("{}").toString("base64");},(r,d)=>{if(r.includes("/git/trees/"))d.tree.find(e=>e.path==="data_intro.json").sha="f".repeat(40);}])await assert.rejects(setup(change).reader.readSnapshot(sha));});
test("truncated tree, symlink and missing PNG rejected",async()=>{for(const change of [(r,d)=>{if(r.includes("/git/trees/"))d.truncated=true;},(r,d)=>{if(r.includes("/git/trees/"))d.tree.find(e=>e.path==="data_intro.json").mode="120000";},(r,d)=>{if(r.includes("/git/trees/"))d.tree=d.tree.filter(e=>!e.path.endsWith(".png"));}])await assert.rejects(setup(change).reader.readSnapshot(sha));});
test("invalid SHA prevents any requests",async()=>{const {reader,calls}=setup();await assert.rejects(reader.readSnapshot("main"));assert.deepEqual(calls,[]);});
