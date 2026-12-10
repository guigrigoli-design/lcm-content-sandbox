"use strict";
// Sandbox only. Read-only snapshot; no fallback to institutional main.
const {createHash}=require("node:crypto");
const {PATHS}=require("./expanded-gate.cjs"),{createCenter}=require("../admin-center/model.cjs");
const {REPO,REPO_ID}=require("./expanded-boundary.cjs");
const API="https://api.github.com/repos/"+REPO,SHA=/^[a-f0-9]{40}$/,PNG=/^[a-z0-9_-]+\.png$/;
const manifest="scripts/public-assets.json",allowed=new Set([...Object.keys(PATHS),manifest]);
const fail=()=>{throw Error("SNAPSHOT_UNCONFIRMED");};
const isSha=x=>typeof x==="string"&&SHA.test(x);
function createSnapshotReader({request,token}){
 if(typeof request!=="function"||typeof token!=="string"||!/^ghs_[A-Za-z0-9_]{10,250}$/.test(token))throw Error("Explicit sandbox read credential required");
 async function get(route){
  const response=await request(API+route,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-snapshot","Authorization":"Bearer "+token}});
  if(response.status!==200||!response.body)fail();
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let text="",length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>2*1024*1024){void reader.cancel().catch(()=>{});fail();}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
 }
 async function identity(){const r=await get("");if(r.id!==REPO_ID||r.full_name!==REPO||r.default_branch!=="main")fail();}
 async function head(){const r=await get("/git/ref/heads/main");if(r.ref!=="refs/heads/main"||r.object?.type!=="commit"||!isSha(r.object.sha))fail();return r.object.sha;}
 async function file(path,sha,expected){
  if(!allowed.has(path)||!isSha(sha)||!isSha(expected))fail();
  const r=await get("/contents/"+path+"?ref="+sha);
  if(r.path!==path||r.type!=="file"||r.encoding!=="base64"||r.sha!==expected||typeof r.content!=="string"||!Number.isSafeInteger(r.size)||r.size<1||r.size>262144)fail();
  const encoded=r.content.replace(/\n/g,""),b=Buffer.from(encoded,"base64");
  if(b.toString("base64")!==encoded||b.length!==r.size||createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")!==r.sha)fail();
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));
 }
 async function readHead(){try{await identity();return await head();}catch{fail();}}
 async function readSnapshot(sha){
  try{
   if(!isSha(sha))fail();await identity();if(await head()!==sha)fail();
   const c=await get("/git/commits/"+sha);if(c.sha!==sha||!isSha(c.tree?.sha))fail();
   const tree=await get("/git/trees/"+c.tree.sha+"?recursive=1");
   if(tree.sha!==c.tree.sha||tree.truncated!==false||!Array.isArray(tree.tree)||tree.tree.length>10000)fail();
   const entries=new Map();for(const e of tree.tree){if(typeof e.path!=="string"||entries.has(e.path))fail();entries.set(e.path,e);}
   const regular=p=>{const e=entries.get(p);if(e?.type!=="blob"||e.mode!=="100644"||!isSha(e.sha))fail();return e.sha;};
   const list=await file(manifest,sha,regular(manifest));
   if(!Array.isArray(list)||list.length>10000||list.some(x=>typeof x!=="string")||new Set(list).size!==list.length)fail();
   const png=list.filter(x=>PNG.test(x));if(!png.length)fail();for(const p of png)regular(p);
   const data=Object.fromEntries(await Promise.all(Object.entries(PATHS).map(async ([p,k])=>[k,await file(p,sha,regular(p))])));
   // Shared approved public PNG inventory, section-specific policy can narrow it later.
   const assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
   createCenter({data,assets});
   const rows=[...data.researchers,...data.coordinators,...data.emeriti,...data.ic.coords,...data.ic.students,...data.domains_info,...data.news];
   for(const row of rows){const value=row.photo??row.image;if(!/^https?:/i.test(value)){const p=value.trim().replace(/^(?:\.\/|img\/researchers\/)/,"").replace(/\?v=\d+$/,"");if(!png.includes(p))fail();}}
   if(await head()!==sha)fail();await identity();
   return {sha,data,assets};
  }catch{fail();}
 }
 return Object.freeze({readHead,readSnapshot});
}
module.exports={createSnapshotReader};
