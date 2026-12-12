"use strict";
// Test-only loopback host, no real credentials, no remote transports.
const http=require("node:http"),fs=require("node:fs"),path=require("node:path"),{Readable}=require("node:stream");
const {handler:staticHandler}=require("./serve.cjs"),{createAdminHandler}=require("../content-review/admin-http.cjs");
const {createExpandedReviewGate}=require("../content-review/expanded-gate.cjs"),fixture=require("./fixtures.js");
const sha="a".repeat(40),token="synthetic.fixture.token",actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const origin="http://127.0.0.1:4190",verifySession=async bearer=>{if(bearer!==token)throw Error("FORBIDDEN");return actor;};
const readSnapshot=async()=>({sha,...fixture}),gate=createExpandedReviewGate({verifySession,readSnapshot,readHead:async()=>sha});
const transfer=require("../content-review/ic-transfer.cjs").createTransferGate({verifySession,readSnapshot,readHead:async()=>sha});
const intents=new Map(),journal={reserve:async x=>{if(intents.has(x.digest))return false;intents.set(x.digest,{...x,state:"reserved"});return true;},record:async x=>{if(!intents.has(x.digest))return false;intents.set(x.digest,{...intents.get(x.digest),...x});return true;}};
const intent=require("../content-review/expanded-intent.cjs").createIntentService({prepare:gate.prepare,verifySession,readHead:async()=>sha,journal});
// Explicit fictional execution evidence, not generated from rehearsal or admission preparation.
const sampleEditorial="e".repeat(64),sampleAdmission="d".repeat(64),recorded=new Map();
const {createSimulatedGit}=require("./simulated-git.cjs");
const executions=new Map(),admissions=new Map();
const simulated=createSimulatedGit({baseSha:sha,loseResponse:p=>p.kind==="expanded-execution-candidate-v1"&&JSON.parse(p.content).pt==="Simular perda de resposta."});
const baseEvidence={baseSha:sha,state:"reconciliation_required_ref",seq:4,treeSha:null,commitSha:null,ref:null,prNumber:null};
const editorial=require("../content-review/expanded-reconciliation.cjs").createReconciliation({verifySession,github:simulated.inspector("expanded-review"),readJournal:async digest=>executions.get(digest)??(digest===sampleEditorial?{...baseEvidence,digest,actorId:actor.userId,path:"data_intro.json",branch:"expanded-review/"+digest}:null)});
const admission=require("../content-review/ic-admission-reconciliation.cjs").createReconciliation({verifySession,github:simulated.inspector("ic-admission"),readJournal:async digest=>admissions.get(digest)??(digest===sampleAdmission?{...baseEvidence,digest,branch:"ic-admission/"+digest,fileDigests:{"data_ic.json":"1".repeat(64),"data_researchers.json":"2".repeat(64)}}:null)});
const recordDecision=async x=>{if(recorded.has(x.decisionId))return false;recorded.set(x.decisionId,x);return true;};
const ed=require("../content-review/expanded-human-decisions.cjs").createHumanDecisionService({verifySession,reconcile:editorial,recordDecision});
const ad=require("../content-review/ic-admission-human-decisions.cjs").createHumanDecisionService({verifySession,reconcile:admission,recordDecision});
// Simulated write adapters only. No network transport, credentials or GitHub API.
const simulatedGithub=simulated.writer;
function simulatedJournal(map,isEditorial){return {reserve:async x=>{if(map.has(x.digest))return false;if(isEditorial){const i=intents.get(x.digest);if(!i||i.state!=="rehearsed"||i.manifestDigest!==x.manifestDigest||i.actorId!==x.actorId||i.sessionId!==x.sessionId)return false;}map.set(x.digest,{...x,state:"reserved",seq:0});return true;},record:async x=>{if(!map.has(x.digest))return false;map.set(x.digest,{...map.get(x.digest),...x,seq:map.get(x.digest).seq+1});return true;}};}
const submitEditorial=require("../content-review/expanded-writer.cjs").createExpandedSubmission({prepare:gate.prepare,verifySession,readHead:async()=>sha,journal:simulatedJournal(executions,true),github:simulatedGithub});
const submitAdmission=require("../content-review/ic-admission-writer.cjs").createAdmissionSubmission({prepare:transfer.prepare,verifySession,readHead:async()=>sha,journal:simulatedJournal(admissions,false),github:simulatedGithub});
const api=createAdminHandler({origin,enableDraftWrites:true,service:{async invoke(op,input){await verifySession(input.bearer);if(op==="snapshot")return {kind:"sandbox-admin-snapshot",sha,...fixture,writeEnabled:false};if(op==="prepare")return gate.prepare(input);if(op==="prepareAdmission")return transfer.prepare(input);if(op==="rehearse")return intent.rehearse(input);if(op==="reconcile")return editorial(input);if(op==="reconcileAdmission")return admission(input);if(op==="previewDecision")return ed.preview(input);if(op==="previewAdmissionDecision")return ad.preview(input);if(op==="decide")return ed.decide(input);if(op==="decideAdmission")return ad.decide(input);if(op==="submit")return submitEditorial(input);if(op==="submitAdmission")return submitAdmission(input);throw Error("DRAFT_WRITES_DISABLED");}}});
const assets=new Map([["/","connected.html"],["/institutional","institutional.html"],["/institutional-session.js","institutional-session.js"],["/institutional-mount.js","institutional-mount.js"],["/institutional-auth-controller.js","institutional-auth-controller.js"],["/institutional-fixture.js","institutional-fixture.js"],["/connected-transport.js","connected-transport.js"],["/connected-client.js","connected-client.js"],["/connected-draft.js","connected-draft.js"],["/connected-observation.js","connected-observation.js"],["/observation-panel.js","observation-panel.js"]]);
const server=http.createServer(async(req,res)=>{
 if(req.headers.host!=="127.0.0.1:4190"){res.writeHead(403);return res.end();}
 try{
  if(req.url.startsWith("/api/admin/")){
   const request=new Request(origin+req.url,{method:req.method,headers:req.headers,...(["GET","HEAD"].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:"half"})});
   const result=await api(request);res.writeHead(result.status,Object.fromEntries(result.headers));return res.end(Buffer.from(await result.arrayBuffer()));
  }
  if(req.method==="GET"&&["/institutional-embedded","/institutional-panel.css"].includes(req.url)){
   res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
   res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
   if(req.url==="/institutional-panel.css"){res.setHeader("Content-Type","text/css; charset=utf-8");return res.end(fs.readFileSync(path.join(__dirname,"institutional-panel.css")));}
   const source=fs.readFileSync(path.join(__dirname,"institutional.html"),"utf8"),fragment=fs.readFileSync(path.join(__dirname,"institutional-panel.html"),"utf8");
   const start=source.indexOf('<div id="institutional-admin"'),end=source.lastIndexOf("</body>");
   if(start<0||end<=start)throw Error("Fixture host anchor changed");
   const host=source.slice(0,start).replace('href="/admin.css"','href="/institutional-panel.css"')+'<p id="status">Host status</p><button type="button" data-section="host-only">Host control</button>';
   res.setHeader("Content-Type","text/html; charset=utf-8");return res.end(host+fragment+source.slice(end));
  }
  if(req.method==="GET"&&assets.has(req.url)){
   res.setHeader("Content-Type",["/","/institutional"].includes(req.url)?"text/html; charset=utf-8":"text/javascript; charset=utf-8");
   res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
   return res.end(fs.readFileSync(path.join(__dirname,assets.get(req.url))));
  }
  return staticHandler(req,res);
 }catch{res.writeHead(503);res.end();}
});
if(require.main===module)server.listen(4190,"127.0.0.1");
