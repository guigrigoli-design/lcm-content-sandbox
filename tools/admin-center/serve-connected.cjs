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
const api=createAdminHandler({origin,service:{async invoke(op,input){await verifySession(input.bearer);if(op==="snapshot")return {kind:"sandbox-admin-snapshot",sha,...fixture,writeEnabled:false};if(op==="prepare")return gate.prepare(input);if(op==="prepareAdmission")return transfer.prepare(input);if(op==="rehearse")return intent.rehearse(input);throw Error("DRAFT_WRITES_DISABLED");}}});
const assets=new Map([["/","connected.html"],["/connected-transport.js","connected-transport.js"],["/connected-client.js","connected-client.js"],["/connected-draft.js","connected-draft.js"]]);
const server=http.createServer(async(req,res)=>{
 if(req.headers.host!=="127.0.0.1:4190"){res.writeHead(403);return res.end();}
 try{
  if(req.url.startsWith("/api/admin/")){
   const request=new Request(origin+req.url,{method:req.method,headers:req.headers,...(["GET","HEAD"].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:"half"})});
   const result=await api(request);res.writeHead(result.status,Object.fromEntries(result.headers));return res.end(Buffer.from(await result.arrayBuffer()));
  }
  if(req.method==="GET"&&assets.has(req.url)){
   res.setHeader("Content-Type",req.url==="/"?"text/html; charset=utf-8":"text/javascript; charset=utf-8");
   res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
   return res.end(fs.readFileSync(path.join(__dirname,assets.get(req.url))));
  }
  return staticHandler(req,res);
 }catch{res.writeHead(503);res.end();}
});
if(require.main===module)server.listen(4190,"127.0.0.1");
