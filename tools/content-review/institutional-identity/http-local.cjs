"use strict";
// Node loopback rehearsal only. No external listener, cookies, CORS, proxy trust or hosted identity.
const http=require("node:http");
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const {repository}=require("../simulation-scope.cjs");
const {validate}=require("../../../js/content-safety.js");
const LIMIT=8192,RESPONSE_LIMIT=300000;
const assets=Object.freeze({
 "/":["../../admin-center/reviewer/index.html","text/html"],
 "/review.css":["../../admin-center/reviewer/review.css","text/css"],
 "/app.mjs":["../../admin-center/reviewer/app.mjs","text/javascript"],
 "/panel.mjs":["../review-recovery/panel.mjs","text/javascript"],
 "/start.mjs":["http-review-start.mjs","text/javascript"]
});
const check=ok=>{if(!ok)throw Error("HTTP_BOUNDARY_BLOCKED");};
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const attempt=x=>uuid(x)&&x[14]==="4"&&"89ab".includes(x[19]);
const binding=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const decisions={approve:["verified_content"],return:["changes_required","missing_evidence"],reject:["invalid_content","policy_conflict"]};
const decision=x=>typeof x?.decision==="string"&&Object.hasOwn(decisions,x.decision)&&decisions[x.decision].includes(x.reasonCode);
const text=(x,n)=>typeof x==="string"&&x.length<=n;
const int=x=>Number.isSafeInteger(x);
const version=x=>int(x)&&x>=1&&x<=100;
const kind=x=>["news","events"].includes(x);
function project(cmd,r){
 check(r&&typeof r==="object");
 if(cmd.action==="logout"){check(exact(r,"closed")&&r.closed===true);return {closed:true};}
 if(cmd.action==="list"&&cmd.page==="mine"){
  check(exact(r,"items")&&Array.isArray(r.items)&&r.items.length<=100);
  check(r.items.every(x=>exact(x,"id,kind,state,title,version")&&uuid(x.id)&&kind(x.kind)&&version(x.version)&&
    text(x.title,260)&&["decided","in_review","submitted"].includes(x.state)));
  return r;
 }
 if(cmd.action==="list"){
  check(r.section==="received"&&r.profile==="Revisor"&&r.title==="Revisão editorial");
  if(cmd.page==="home"){check(exact(r,"checking,history,profile,section,title,work")&&
   [r.checking,r.history,r.work].every(x=>int(x)&&x>=0&&x<=100));return r;}
  check(exact(r,"items,now,profile,section,title")&&int(r.now)&&Array.isArray(r.items)&&r.items.length<=100);
  check(r.items.every(x=>(exact(x,"expiresAt,id,kind,mandate,state,title,version")||
   (cmd.page==="history"&&exact(x,"decision,expiresAt,id,kind,mandate,state,title,version")&&Object.hasOwn(decisions,x.decision)))&&
   uuid(x.id)&&uuid(x.mandate)&&kind(x.kind)&&version(x.version)&&int(x.expiresAt)&&
   ["ready","receipt"].includes(x.state)&&text(x.title,260)));
  return r;
 }
 if(cmd.action==="open"){
  if(exact(r,"previous")){const p=r.previous;check(exact(p,"attempt,id,mandate")&&p.id===cmd.id&&p.mandate===cmd.mandate&&attempt(p.attempt));return r;}
  const v=r.view;check(exact(r,"view")&&exact(v,"binding,content,id,version")&&v.id===cmd.id&&version(v.version)&&binding(v.binding)&&
   Array.isArray(v.content)&&v.content.length<=2000&&(validate("news",v.content)||validate("events",v.content)));return r;
 }
 if(cmd.action==="save"){check(exact(r,"saved")&&r.saved===true);return r;}
 check(exact(r,"result"));const v=r.result;
 if(cmd.action==="write"){check(exact(v,"attempt,decision,decisionId,id,reasonCode")&&v.id===cmd.id&&v.attempt===cmd.attempt&&
  uuid(v.decisionId)&&decision(v)&&v.decision===cmd.decision&&v.reasonCode===cmd.reasonCode);return r;}
 check(cmd.action==="read");
 if(exact(v,"mayRetry,state")){check(v.mayRetry===false&&["not_visible","unmatched"].includes(v.state));return r;}
 check(exact(v,"attempt,decidedAt,decision,decisionId,id,mayRetry,reasonCode,state")&&v.state==="confirmed"&&
  v.mayRetry===false&&v.id===cmd.id&&v.attempt===cmd.attempt&&uuid(v.decisionId)&&decision(v)&&
  typeof v.decidedAt==="string"&&Number.isFinite(Date.parse(v.decidedAt)));
 return r;
}
async function serveAuthenticatedLocal({mode,transport,ttlMs=300000,maxInflight=8}){
 check(mode==="local-test"&&repository==="guigrigoli-design/lcm-content-sandbox"&&typeof transport?.dispatch==="function"&&
  int(ttlMs)&&ttlMs>=1000&&ttlMs<=300000&&int(maxInflight)&&maxInflight>=1&&maxInflight<=16);
 const expires=Date.now()+ttlMs;let origin,closed=false,inflight=0;
 const files=new Map(Object.entries(assets).map(([url,[path,type]])=>[url,[readFileSync(join(__dirname,path)),type]]));
 const server=http.createServer({maxHeaderSize:24000},async(req,res)=>{
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");res.setHeader("Cross-Origin-Resource-Policy","same-origin");
  res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader("X-Frame-Options","DENY");res.setHeader("Connection","close");
  const send=(status,value)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(value));};
  let claimed=false,write=false,dispatched=false;
  try{
   if(!origin||req.socket.remoteAddress!=="127.0.0.1"||req.headers.host!==origin.slice(7))return send(403,{error:"BLOCKED"});
   if(closed||Date.now()>=expires)return send(403,{error:"BLOCKED"});
   const count=k=>req.rawHeaders.filter((v,i)=>i%2===0&&v.toLowerCase()===k).length;
   if(count("host")!==1||["forwarded","x-forwarded-for","x-forwarded-host","x-forwarded-proto","cookie"].some(k=>Object.hasOwn(req.headers,k)))return send(403,{error:"BLOCKED"});
   if(req.method==="GET"&&files.has(req.url)){
    if(req.headers.origin&&req.headers.origin!==origin)return send(403,{error:"BLOCKED"});
    const [bytes,type]=files.get(req.url);res.writeHead(200,{"Content-Type":type+"; charset=utf-8"});return res.end(bytes);
   }
   if(req.url!=="/console")return send(404,{error:"BLOCKED"});
   if(req.method!=="POST"){res.setHeader("Allow","POST");return send(405,{error:"BLOCKED"});}
   if(count("origin")!==1||req.headers.origin!==origin||
    (req.headers["sec-fetch-site"]!==undefined&&req.headers["sec-fetch-site"]!=="same-origin")||
    count("authorization")!==1||typeof req.headers.authorization!=="string"||
    !/^Bearer [A-Za-z0-9._~-]{1,16384}$/.test(req.headers.authorization))return send(403,{error:"BLOCKED"});
   if(count("content-type")!==1||req.headers["content-type"]!=="application/json"||req.headers["content-encoding"])return send(415,{error:"BLOCKED"});
   if(req.headers["content-length"]!==undefined&&Number(req.headers["content-length"])>LIMIT)return send(413,{error:"BLOCKED"});
   if(inflight>=maxInflight)return send(429,{error:"BLOCKED"});inflight++;claimed=true;
   let bytes=0;const chunks=[];
   // Do not destroy the stream before sending the bounded rejection.
   for await(const chunk of req){bytes+=chunk.length;if(bytes>LIMIT){send(413,{error:"BLOCKED"});return;}chunks.push(chunk);}
   if(!req.complete||closed||Date.now()>=expires)return send(403,{error:"BLOCKED"});
   let cmd;
   try{cmd=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{return send(400,{error:"BLOCKED"});}
   if(!cmd||typeof cmd!=="object"||Array.isArray(cmd)||!["list","open","save","write","read","logout"].includes(cmd.action)||
    Object.keys(cmd).some(k=>!["action","page","id","mandate","attempt","binding","decision","reasonCode"].includes(k)))return send(400,{error:"BLOCKED"});
   // Router still checks exact command shapes and authorization. Reject non-scalar inputs before dispatch.
   if(Object.values(cmd).some(v=>typeof v!=="string"||v.length>260))return send(400,{error:"BLOCKED"});
   write=cmd.action==="write";dispatched=true;
   const result=await transport.dispatch({bearer:req.headers.authorization.slice(7),command:cmd});
   if(closed||Date.now()>=expires)throw Error("EXPIRED");
   // Snapshot once; validate the exact JSON representation that will be sent.
   const encoded=JSON.stringify(result);
   if(typeof encoded!=="string"||Buffer.byteLength(encoded)>RESPONSE_LIMIT)throw Error("RESPONSE_LIMIT");
   project(cmd,JSON.parse(encoded));
   if(!res.destroyed&&!res.writableEnded){res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});res.end(encoded);}
  }catch{send(409,{error:write&&dispatched?"WRITE_UNCONFIRMED":"BLOCKED",mayRetry:false});}
  finally{if(claimed)inflight--;}
 });
 server.requestTimeout=10000;server.headersTimeout=5000;server.setTimeout(15000,s=>s.destroy());
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 origin="http://127.0.0.1:"+server.address().port;
 let stopping;const close=()=>{if(!stopping){closed=true;clearTimeout(timer);stopping=new Promise(resolve=>server.close(resolve));server.closeAllConnections();}return stopping;};
 const timer=setTimeout(()=>{void close();},Math.max(1,expires-Date.now()));timer.unref();
 return Object.freeze({origin,close});
}
module.exports={serveAuthenticatedLocal,project};
