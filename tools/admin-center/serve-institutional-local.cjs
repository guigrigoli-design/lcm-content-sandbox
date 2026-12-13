"use strict";
// Exclusive local rehearsal server; synthetic data and authentication only.
const http=require("node:http"),fs=require("node:fs"),path=require("node:path"),{Readable}=require("node:stream");
const {handler:staticHandler}=require("./serve.cjs"),{createInstitutionalLocalHttp}=require("../content-review/institutional-local-http.cjs");
const fixture=require("./fixtures.js"),plan=require("../content-review/institutional-read-plan.json");
const origin="http://127.0.0.1:4191",sha=(process.argv.includes("--review-ui")?"b":"a").repeat(40),actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const config={mode:"local-test",origin,verifySession:async t=>t==="synthetic.fixture.token"?actor:process.argv.includes("--review-ui")&&t==="synthetic.reviewfixture.token"?{...actor,userId:"44444444-4444-4444-8444-444444444444",sessionId:"55555555-5555-4555-8555-555555555555"}:null,readHead:async()=>sha,readSnapshot:async()=>({kind:"institutional-local-migrated-snapshot-v1",repository:plan.repository,repositoryId:plan.repositoryId,stage:"local-rehearsal",schema:"three-domains-v1",sha,...structuredClone(fixture)})};
const api=createInstitutionalLocalHttp(config);
const polished=process.argv.includes("--polished-ui"),polish=require("./polish-interface.cjs"),draftMode=process.argv.includes("--draft-ui"),reviewMode=process.argv.includes("--review-ui"),draftUI=require(reviewMode?"./review-ui-local.cjs":"./lifecycle-ui-local.cjs");
if(draftMode&&!polished)throw Error("LOCAL_DRAFT_UI_REQUIRES_POLISH");
const pgMode=process.argv.includes("--draft-pg-ci");
if(pgMode&&(!draftMode||process.env.GITHUB_REPOSITORY!=="guigrigoli-design/lcm-content-sandbox"||process.env.GITHUB_REPOSITORY_ID!=="1489289295"||process.env.PGHOST!=="127.0.0.1"||process.env.PGDATABASE!=="lcm_local_ci"||process.env.LCM_DISPOSABLE_BROWSER_DB!=="yes"))throw Error("DISPOSABLE_CI_ONLY");
const pools=pgMode?require("../content-review/local-pools.cjs").createLocalPools({Pool:require("pg").Pool,host:"127.0.0.1",port:5432,database:"lcm_local_ci",credentials:Object.fromEntries(["authorizer","writer","reader","decider"].map(k=>[k,{user:"lcm_login_"+k,password:"synthetic-password-"+k}])),limits:{max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:10000,statementTimeoutMs:1000,lockTimeoutMs:500,queryTimeoutMs:3000}}):null;
if(reviewMode&&(!pgMode||!pools))throw Error("REVIEW_UI_DISPOSABLE_PG_ONLY");
const reviewConfig=reviewMode?{mode:config.mode,verifySession:config.verifySession,readHead:config.readHead,readSnapshot:config.readSnapshot,query:pools.writerQuery}:null;
const queueApi=reviewMode?require("../content-review/review-queue-http-local.cjs").createReviewQueueHandler({origin,queue:require("../content-review/review-queue.cjs").createReviewQueue(reviewConfig)}):null;
const decisionApi=reviewMode?require("../content-review/review-decisions-http-local.cjs").createReviewDecisionHandler({origin,decisions:require("../content-review/review-decisions.cjs").createReviewDecisions(reviewConfig)}):null;
const draftApi=draftMode?require("./draft-fixture-store.cjs").create(config,{queryOverride:pools?.writerQuery}):null;
const admissionDraftApi=draftMode?require("./draft-fixture-store.cjs").create(config,{admission:true,queryOverride:pools?.writerQuery}):null;
const scripts=new Set(["institutional-session.js","institutional-mount.js","institutional-auth-controller.js","institutional-fixture.js","connected-transport.js","connected-client.js","institutional-local-client.js"]);
const shared=new Set(["/safety.js","/academic-model.js","/members-model.js","/structure-model.js","/ic-model.js","/intro-model.js","/admin-model.js","/admin-editor.js","/transfer-preview.js"]);
const server=http.createServer(async(req,res)=>{
 if(req.headers.host!=="127.0.0.1:4191"){res.writeHead(403);return res.end();}
 try{
  if(req.url.startsWith("/api/admin/")){
   const handler=queueApi&&req.url.startsWith("/api/admin/review-queue/")?queueApi:decisionApi&&req.url.startsWith("/api/admin/review-decisions/")?decisionApi:admissionDraftApi&&req.url.startsWith("/api/admin/admission/drafts/")?admissionDraftApi:draftApi&&req.url.startsWith("/api/admin/drafts/")?draftApi:api;
   const r=await handler(new Request(origin+req.url,{method:req.method,headers:req.headers,...(["GET","HEAD"].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:"half"})}));
   res.writeHead(r.status,Object.fromEntries(r.headers));return res.end(Buffer.from(await r.arrayBuffer()));
  }
  if(req.method!=="GET"){res.writeHead(405);return res.end();}
  if(shared.has(req.url)&&!(polished&&req.url==="/admin-editor.js"))return staticHandler(req,res);
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
  if(req.url==="/"){
   const host=fs.readFileSync(path.join(__dirname,"institutional.html"),"utf8"),fragment=fs.readFileSync(path.join(__dirname,"institutional-panel.html"),"utf8"),start=host.indexOf('<div id="institutional-admin"');
   if(start<0)throw Error("HOST_ANCHOR");
   const prefix=host.slice(0,start).replace('href="/admin.css"','href="/institutional-panel.css"').replace('<script defer src="/connected-draft.js"></script>','<script defer src="/institutional-local-client.js"></script>').replace('<script defer src="/connected-observation.js"></script>','').replace('<script defer src="/observation-panel.js"></script>','');
   res.setHeader("Content-Type","text/html; charset=utf-8");const page=prefix+fragment+"</body></html>";return res.end(draftMode?draftUI.page(polish.page(page)):polished?polish.page(page):page);
  }
  if(polished&&req.url==="/admin-editor.js"){res.setHeader("Content-Type","text/javascript; charset=utf-8");const js=polish.editor(fs.readFileSync(path.join(__dirname,"editor.js"),"utf8"));return res.end(draftMode?draftUI.editor(js):js);}
  if(polished&&req.url==="/institutional-panel.css"){res.setHeader("Content-Type","text/css; charset=utf-8");return res.end(fs.readFileSync(path.join(__dirname,"institutional-panel.css"),"utf8")+"\n"+fs.readFileSync(path.join(__dirname,"polished-interface.css"),"utf8"));}
  if(reviewMode&&req.url==="/connected-transport.js"){
   res.setHeader("Content-Type","text/javascript; charset=utf-8");
   return res.end(require("./review-transport-local.cjs")(fs.readFileSync(path.join(__dirname,"connected-transport.js"),"utf8")));
  }
  if(draftMode&&["/connected-client.js","/institutional-local-client.js"].includes(req.url)){res.setHeader("Content-Type","text/javascript; charset=utf-8");const js=fs.readFileSync(path.join(__dirname,req.url.slice(1)),"utf8");return res.end(req.url==="/connected-client.js"?draftUI.transport(js):draftUI.client(js));}
  if(reviewMode&&req.url==="/institutional-fixture.js"){res.setHeader("Content-Type","text/javascript; charset=utf-8");return res.end(draftUI.fixture(fs.readFileSync(path.join(__dirname,"institutional-fixture.js"),"utf8")));}
  if(req.url==="/institutional-panel.css"||scripts.has(req.url.slice(1))){
   res.setHeader("Content-Type",req.url.endsWith(".css")?"text/css; charset=utf-8":"text/javascript; charset=utf-8");return res.end(fs.readFileSync(path.join(__dirname,req.url.slice(1))));
  }
  res.writeHead(404);res.end();
 }catch{res.writeHead(503);res.end();}
});
if(require.main===module){server.listen(4191,"127.0.0.1");if(pools)process.on("SIGTERM",()=>server.close(()=>pools.close().then(()=>process.exit(0),()=>process.exit(1))));}
