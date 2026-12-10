"use strict";
const {createHash}=require("node:crypto");
const REPO="guigrigoli-design/lcm-content-sandbox",API="https://api.github.com/repos/"+REPO;
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const allowed=new Set(["data_ic.json","data_researchers.json"]);
const states=new Set(["reserved","before_tree","after_tree","before_commit","after_commit","before_ref","after_ref","before_pr","after_pr","completed","reconciliation_required_tree","reconciliation_required_commit","reconciliation_required_ref","reconciliation_required_pr","reconciliation_required_complete"]);
const isSha=s=>typeof s==="string"&&SHA.test(s);
const fail=()=>{throw Error("RECONCILIATION_UNCONFIRMED");};
function createReadOnlyInspector({request,token}){
 if(typeof request!=="function"||typeof token!=="string"||!token||token.length>8192||/[\r\n]/.test(token))throw Error("Explicit read-only transport required");
 request=require("./ic-admission-boundary.cjs").restrictTransport(request);
 async function get(route,absent=false){
  const r=await request(API+route,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-reconciliation-readonly",Authorization:"Bearer "+token}});
  if(absent&&r.status===404)return null;
  if(r.status!==200||!r.body)fail();
  const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){void reader.cancel().catch(()=>{});fail();}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}finally{reader.releaseLock();}
 }
 return Object.freeze({
  async ref(d){if(!DIGEST.test(d))fail();const r=await get("/git/ref/heads/ic-admission/"+d,true);if(r===null)return null;if(r.ref!=="refs/heads/ic-admission/"+d||r.object?.type!=="commit"||!isSha(r.object?.sha))fail();return r.object.sha;},
  async head(){const r=await get("/git/ref/heads/main");if(r.ref!=="refs/heads/main"||r.object?.type!=="commit"||!isSha(r.object?.sha))fail();return r.object.sha;},
  async commit(sha){if(!isSha(sha))fail();return get("/git/commits/"+sha);},
  async compare(base,sha){if(!isSha(base)||!isSha(sha))fail();return get("/compare/"+base+"..."+sha);},
  async file(path,sha){if(!allowed.has(path)||!isSha(sha))fail();const f=await get("/contents/"+path+"?ref="+sha);if(f.path!==path||f.type!=="file"||f.encoding!=="base64"||!isSha(f.sha)||typeof f.content!=="string"||!Number.isSafeInteger(f.size)||f.size<0||f.size>262144)fail();const b=Buffer.from(f.content,"base64");if(b.length!==f.size||createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")!==f.sha)fail();return {content:new TextDecoder("utf-8",{fatal:true}).decode(b),sha:f.sha};},
  async pulls(d){if(!DIGEST.test(d))fail();const p=await get("/pulls?state=all&per_page=100&head="+encodeURIComponent("guigrigoli-design:ic-admission/"+d));if(!Array.isArray(p)||p.length>=100)fail();return p;}
 });
}
function createReconciliation({verifySession,readJournal,github}){
 if(typeof verifySession!=="function"||typeof readJournal!=="function"||!["ref","head","commit","compare","file","pulls"].every(k=>typeof github?.[k]==="function"))throw Error("Trusted dependencies required");
 function actor(a){if(!a||a.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))throw Error("FORBIDDEN");return a;}
 function snapshot(j,d){if(!j||j.digest!==d||!j.fileDigests||Object.keys(j.fileDigests).length!==2||![...allowed].every(k=>Object.hasOwn(j.fileDigests,k)&&typeof j.fileDigests[k]==="string"&&DIGEST.test(j.fileDigests[k]))||!isSha(j.baseSha)||!states.has(j.state)||!Number.isSafeInteger(j.seq)||j.seq<0||j.branch!=="ic-admission/"+d||(j.treeSha!=null&&!isSha(j.treeSha))||(j.commitSha!=null&&(!isSha(j.commitSha)||!j.treeSha))||(j.ref!=null&&(j.ref!=="refs/heads/"+j.branch||!j.commitSha))||(j.prNumber!=null&&(!Number.isSafeInteger(j.prNumber)||j.prNumber<1||!j.ref)))fail();return {digest:d,fileDigests:Object.fromEntries([...allowed].map(k=>[k,j.fileDigests[k]])),baseSha:j.baseSha,state:j.state,seq:j.seq,branch:j.branch,treeSha:j.treeSha??null,commitSha:j.commitSha??null,ref:j.ref??null,prNumber:j.prNumber??null};}
 return async ({bearer,digest})=>{
  if(typeof bearer!=="string"||!bearer||bearer.length>16384||typeof digest!=="string"||!DIGEST.test(digest))throw Error("INVALID_REQUEST");
  const who=actor(await verifySession(bearer));
  let result;
  try{
   const j=snapshot(await readJournal(digest),digest);
   const [ref,pulls,head]=await Promise.all([github.ref(digest),github.pulls(digest),github.head()]);
   if(!isSha(head)||!Array.isArray(pulls)||pulls.length>=100||(ref!==null&&!isSha(ref)))fail();
   const baseDrift=head!==j.baseSha,report={kind:"ic-admission-reconciliation-report",digest,state:j.state,seq:j.seq,baseDrift,requiresHumanReview:true,mayRetry:false};
   const finish=(status,extra={})=>({...report,status,...extra});
   if(ref===null){
    result=finish(pulls.length||j.ref||j.prNumber?"CONFLICT_OR_REMOVED_REF":"NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT");
   }else if(j.commitSha&&j.commitSha!==ref){
    result=finish("CONFLICTING_REF");
   }else{
    const c=await github.commit(ref);
    if(c.sha!==ref||!isSha(c.tree?.sha)||c.parents?.length!==1||c.parents[0].sha!==j.baseSha||c.message!=="LCM IC admission "+digest||(j.treeSha&&j.treeSha!==c.tree.sha))fail();
    const diff=await github.compare(j.baseSha,ref);
    if(diff.status!=="ahead"||diff.ahead_by!==1||diff.behind_by!==0||diff.total_commits!==1||diff.commits?.length!==1||diff.commits[0].sha!==ref||diff.files?.length!==2||![...allowed].every(k=>diff.files.filter(f=>f.filename===k&&f.status==="modified").length===1))fail();
    for(const path of allowed){
     const file=await github.file(path,ref),entry=diff.files.find(f=>f.filename===path);
     if(file.sha!==entry.sha||createHash("sha256").update(file.content).digest("hex")!==j.fileDigests[path])fail();
    }
    const evidence={commitSha:ref,treeSha:c.tree.sha};
    if(pulls.length===0)result=finish(j.prNumber?"CONFLICTING_PR":"MATCHING_REF_NO_VISIBLE_PR",evidence);
    else if(pulls.length!==1)result=finish("AMBIGUOUS_PRS",evidence);
    else{
     const p=pulls[0];
     if(!Number.isSafeInteger(p.number)||p.number<1||p.head?.ref!==j.branch||p.head?.sha!==ref||p.head?.repo?.full_name!==REPO||p.base?.ref!=="main"||p.base?.repo?.full_name!==REPO||!isSha(p.base?.sha)||(j.prNumber&&j.prNumber!==p.number))fail();
     result=finish(p.state==="open"&&p.draft===true&&p.base.sha===j.baseSha?"MATCHING_DRAFT_PR":"PR_CHANGED_REQUIRES_REVIEW",{...evidence,prNumber:p.number});
    }
   }
   // Detect a journal change during inspection; not an atomic distributed snapshot.
   if(await github.head()!==head||await github.ref(digest)!==ref||JSON.stringify(await github.pulls(digest))!==JSON.stringify(pulls)||JSON.stringify(snapshot(await readJournal(digest),digest))!==JSON.stringify(j))result={kind:"ic-admission-reconciliation-report",digest,status:"OBSERVATION_CHANGED",requiresHumanReview:true,mayRetry:false};
  }catch{result={kind:"ic-admission-reconciliation-report",digest,status:"UNCONFIRMED",requiresHumanReview:true,mayRetry:false};}
  const again=actor(await verifySession(bearer));if(again.userId!==who.userId||again.sessionId!==who.sessionId)throw Error("FORBIDDEN");
  return Object.freeze(result);
 };
}
module.exports={createReadOnlyInspector,createReconciliation};
