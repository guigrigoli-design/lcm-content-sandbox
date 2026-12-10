"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createHash,generateKeyPairSync}=require("node:crypto");
const {createLocalExecutor,restrictLocalAuth,openLocalJournal}=require("../tools/content-review/local-executor.cjs");
const fixture=require("./fixtures/content-sandbox.json"),repo="guigrigoli-design/lcm-content-sandbox",base="a".repeat(40),tree="b".repeat(40),newTree="c".repeat(40),commit="d".repeat(40);
const user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222",bearer="synthetic.test.token";
function setup({active=true,aal="aal2",dbOk=true,enableDraftWrites=true,badBlob=false,badBaseline=false,failRef=false}={}){
 const calls=[],records=[];let keys=0,closed=0,branch,head=base;
 const reply=(x,status=200)=>new Response(JSON.stringify(x),{status});
 const executor=createLocalExecutor({enableDraftWrites,
  auth:{url:"http://127.0.0.1:54321",publicKey:"sb_publishable_synthetic",createClient:(url,key,opt)=>{
   assert.equal(url,"http://127.0.0.1:54321");assert.equal(opt.auth.persistSession,false);
   return {auth:{getUser:async()=>({data:{user:{id:user}}}),getClaims:async()=>({data:{claims:{sub:user,role:"authenticated",aal,session_id:session}}})},
    rpc:async name=>({data:name==="lcm_access_context"?[{user_id:user,role:"administrator",access_granted:active,mfa_required:false}]:active})};
  }},localRequest:async()=>{throw Error("mock SDK must not make network requests");},
  githubRequest:async(url,opt)=>{
   calls.push({url,method:opt.method});
   if(url.endsWith("/git/ref/heads/main"))return reply({ref:"refs/heads/main",object:{type:"commit",sha:head}});
   if(url.includes("/contents/")){
    const path=url.split("/contents/")[1].split("?")[0];
    let rows=path==="data_news.json"?fixture.news:path==="data_events.json"?fixture.events:fixture.assets;
    if(badBaseline&&path==="data_news.json")rows=[];
    const bytes=Buffer.from(JSON.stringify(rows));
    return reply({type:"file",path,encoding:"base64",content:bytes.toString("base64"),size:bytes.length,sha:badBlob?base:createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")});
   }
   if(url.endsWith("/access_tokens"))return reply({token:"ghs_SYNTHETIC_TEST",expires_at:new Date(Date.now()+3600000).toISOString(),permissions:{contents:"write",pull_requests:"write",metadata:"read"},repositories:[{id:1489289295,full_name:repo}]},201);
   if(url.endsWith("/git/commits/"+base))return reply({sha:base,tree:{sha:tree}});
   if(url.endsWith("/git/trees"))return reply({sha:newTree});
   if(url.endsWith("/git/commits"))return reply({sha:commit,tree:{sha:newTree},parents:[{sha:base}]});
   if(url.endsWith("/git/refs")){if(failRef)throw Error("synthetic upstream secret");branch=JSON.parse(opt.body).ref;return reply({ref:branch,object:{sha:commit,type:"commit"}});}
   if(url.endsWith("/pulls"))return reply({number:42,draft:true,state:"open",head:{ref:branch.slice(11),sha:commit,repo:{full_name:repo}},base:{ref:"main",sha:base,repo:{full_name:repo}}});
   throw Error("unexpected");
  },
  connect:async cfg=>{assert.deepEqual(cfg,{host:"127.0.0.1",port:5432,database:"lcm_sandbox",user:"lcm_sandbox_writer_login"});
   return {query:async(sql,args)=>{if(sql.startsWith("select current_database"))return {rows:[{ok:dbOk}]};records.push({sql,args});return {rows:[{ok:true}]};},close:async()=>{closed++;}};
  },app:{clientId:"Iv1_SYNTHETIC",installationId:123},loadAppKey:async()=>{keys++;return generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}}).privateKey;}
 });
 return {executor,calls,records,keys:()=>keys,closed:()=>closed,drift:()=>{head="e".repeat(40);}};
}
const input={bearer,type:"news"},approved=p=>({...input,confirmation:"SANDBOX_DRAFT_ONLY",approvedDigest:p.digest});
test("preview of both synthetic types reads only immutable sandbox data and never loads credentials",async()=>{
 const f=setup();for(const type of ["news","events"]){const p=await f.executor.preview({bearer,type});assert.equal(p.repository,repo);assert.equal(p.repositoryId,1489289295);assert.equal(p.changes.length,1);assert.match(p.content,/homologação local/);assert.equal(p.requiresHumanReview,true);}
 assert.equal(f.keys(),0);assert.equal(f.records.length,0);assert.ok(f.calls.every(c=>c.method==="GET"&&c.url.startsWith("https://api.github.com/repos/"+repo+"/")));
});
test("wrong role assurance, invalid blob, non-synthetic baseline and unknown type stop preview",async()=>{
 for(const options of [{active:false},{aal:"aal1"},{badBlob:true},{badBaseline:true}]){const f=setup(options);await assert.rejects(f.executor.preview(input),{message:"PREVIEW_DENIED"});assert.equal(f.keys(),0);}
 await assert.rejects(setup().executor.preview({bearer,type:"__proto__"}),{message:"PREVIEW_DENIED"});
});
test("disabled write, incorrect digest and changed base stop before key or mutation",async()=>{
 const disabled=setup({enableDraftWrites:false});await assert.rejects(disabled.executor.submit(approved(await disabled.executor.preview(input))),{message:"DRAFT_WRITE_DISABLED"});assert.equal(disabled.keys(),0);
 const f=setup(),p=await f.executor.preview(input);await assert.rejects(f.executor.submit({...approved(p),approvedDigest:"0".repeat(64)}),{message:"SUBMISSION_UNCONFIRMED_STOP"});f.drift();await assert.rejects(f.executor.submit(approved(p)));assert.equal(f.keys(),0);assert.ok(f.calls.every(c=>c.method==="GET"));
});
test("dedicated journal preflight rejects incorrect identity before key",async()=>{
 const f=setup({dbOk:false});await assert.rejects(f.executor.submit(approved(await f.executor.preview(input))));assert.equal(f.keys(),0);assert.equal(f.closed(),1);assert.ok(f.calls.every(c=>c.method==="GET"));
});
test("composed synthetic submission persists audit stages and returns only draft identity",async()=>{
 const f=setup(),out=await f.executor.submit(approved(await f.executor.preview(input)));assert.equal(out.prNumber,42);assert.equal(out.kind,"draft-pr-created");assert.equal(f.keys(),1);assert.equal(f.closed(),1);assert.equal(f.records.length,10);assert.equal(f.records.at(-1).args[1],"completed");assert.ok(!JSON.stringify(out).includes("ghs_"));assert.equal(f.calls.filter(c=>c.method==="POST").length,5);
});
test("uncertain external effect stops, records reconciliation, and never retries",async()=>{
 const f=setup({failRef:true});await assert.rejects(f.executor.submit(approved(await f.executor.preview(input))),{message:"RECONCILIATION_REQUIRED"});assert.equal(f.records.at(-1).args[1],"reconciliation_required_ref");assert.equal(f.calls.filter(c=>c.url.endsWith("/git/refs")).length,1);assert.equal(f.calls.filter(c=>c.url.endsWith("/pulls")).length,0);assert.equal(f.closed(),1);
});
test("local Auth transport blocks hosted endpoints, alternate routes and redirects",async()=>{
 const calls=[],send=restrictLocalAuth(async(...args)=>{calls.push(args);return true;});
 for(const url of ["https://example.supabase.co/auth/v1/user","http://localhost:54321/auth/v1/user","http://127.0.0.1:54321/auth/v1/admin/users","http://127.0.0.1:54321/rest/v1/profiles"])await assert.rejects(send(url));
 await send("http://127.0.0.1:54321/auth/v1/user",{redirect:"follow"});assert.equal(calls.length,1);assert.equal(calls[0][1].redirect,"error");
});

test("CLI accepts only explicit synthetic commands, never reads bearer before confirmation",async()=>{
 const {parseArgs,runCommand}=require("../tools/content-review/local-command.cjs");
 for(const args of [["merge","news"],["submit","news"],["preview","news","secret"],["preview","arbitrary"]])assert.throws(()=>parseArgs(args));
 let reads=0;const f=setup(),deps={executor:f.executor,getBearer:async()=>{reads++;return bearer;},confirm:async()=>"no"};
 const p=await runCommand(["preview","news"],deps);assert.equal(reads,1);
 await assert.rejects(runCommand(["submit","news",p.digest],deps),{message:"OPERATOR_CONFIRMATION_REQUIRED"});assert.equal(reads,1);assert.equal(f.keys(),0);
});
