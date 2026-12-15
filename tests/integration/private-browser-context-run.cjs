"use strict";
const assert=require("node:assert/strict"),{spawn}=require("node:child_process"),{setTimeout:delay}=require("node:timers/promises");
const {writeFileSync,unlinkSync,readFileSync}=require("node:fs"),{join}=require("node:path");
const origin="http://127.0.0.1:18771";
module.exports=async function exercise({db,transaction,readFile,author,reviewer,head,aid,subject,rev,r,receiptCount}){
 assert.equal(process.env.LCM_PRIVATE_BROWSER_CI,"yes");assert.equal(process.env.LCM_LOCKED_CONTEXT_ASSERTION,"yes");
 assert.equal(process.env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-content-sandbox");
 assert.equal(process.env.GITHUB_REPOSITORY_ID,"1489289295");
 assert.equal(process.env.PGHOST,"127.0.0.1");assert.equal(process.env.PGDATABASE,"lcm_local_ci");
 assert.equal((await db.query("select current_database() as db")).rows[0].db,"lcm_local_increment");
 const {chromium}=require("playwright"),v=await import("./access-vectors.mjs"),j=await import("./jwt-vectors.mjs");
 const ak=await v.key("RS256","browser-access"),sk=await j.key("ES256","browser-auth"),stamp=Math.floor(Date.now()/1000);
 const access=await v.sign(ak,v.claims({sub:subject,iat:stamp-1,exp:stamp+240}));
 const token=async a=>j.sign(sk,j.claims({sub:a.userId,session_id:a.sessionId,iat:stamp-1,exp:stamp+240}));
 const good=await token(reviewer),cross=await token(author);
 const bundle=require("../../tools/content-review/dev-integration/private-package.cjs").createPrivatePackage({mode:"local-test",configuredMarker:"03g7f5-local-only"});
 const assets={};for(const route of ["/","/start.mjs","/review.css"])assets[route]=await bundle.loadAsset(route);
 const generated=join(__dirname,".private-browser-generated.mjs");
 let written=false,installed=false,child,browser,ended=false,spawnError,log="";
 const original=(await db.query("select aal::text as aal from auth.sessions where id=$1",[reviewer.sessionId])).rows[0].aal;
 const roles={QUEUE:["lcm_queue_login","synthetic-queue-only"],RECEIPT:["lcm_receipt_login","synthetic-receipt-only"],ASSESSMENT:["lcm_assessment_login","synthetic-assessment-only"],LINK:["lcm_browser_link_login","synthetic-browser-link"],GRANT:["lcm_browser_grant_login","synthetic-browser-grant"],IDENTITY:["lcm_browser_identity_login","synthetic-browser-identity"]};
 const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"};
 for(const [name,[user,password]] of Object.entries(roles))env["CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_"+name]="postgres://"+user+":"+password+"@127.0.0.1:5432/lcm_local_increment";
 const call=async(command,bearer=good,assertion=access)=>fetch(origin+"/console",{method:"POST",redirect:"error",headers:{Origin:origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":assertion},body:JSON.stringify(command),signal:AbortSignal.timeout(25000)});
 const list={action:"list",page:"received"};
 try{
  await transaction(db,readFile("private-browser-fixture.sql"));installed=true;
  writeFileSync(generated,"export default "+JSON.stringify({accessKey:ak.jwk,authKey:sk.jwk,head,authorityId:aid,revision:rev,assets})+";\n",{flag:"wx",mode:0o600});written=true;
  child=spawn("npx",["--yes","wrangler@4.171.1","dev","--local","--ip","127.0.0.1","--port","18771","--inspector-port","18871","--config","tests/integration/wrangler-private-browser.json"],{env,detached:true,stdio:["ignore","pipe","pipe"]});
  for(const stream of [child.stdout,child.stderr])stream.on("data",b=>{log=(log+b.toString()).slice(-16000);});
  child.on("error",e=>{spawnError=e;ended=true;});child.on("exit",()=>{ended=true;});
  let ready=false;
  for(let i=0;i<90&&!ended;i++){
   try{const response=await fetch(origin,{signal:AbortSignal.timeout(1000),headers:{"Cf-Access-Jwt-Assertion":access}});if(response.status===200&&(await response.text()).includes("SOMENTE LEITURA")){ready=true;break;}}catch{}
   await delay(1000);
  }
  assert(ready,"PRIVATE_BROWSER_WORKER_NOT_READY");
  assert.equal((await fetch(origin)).status,403);
  assert.equal((await fetch(origin+"/docs/03g7f5-private-distribution.json",{headers:{"Cf-Access-Jwt-Assertion":access}})).status,404);
  const crossed=await call(list,cross);assert([403,409].includes(crossed.status));
  const directStart=Date.now(),initial=await call(list);console.log("PRIVATE_DIRECT_TIMING "+JSON.stringify({status:initial.status,elapsedMs:Date.now()-directStart}));assert.equal(initial.status,200);const items=(await initial.json()).items;
  const expected=items.find(x=>x.id===r.id);assert(expected,"fixture proposal must be present");
  const denied=await call({action:"save",page:"received",id:r.id,mandate:r.mandate,attempt:j.id(999),binding:"a".repeat(64)});assert.equal(denied.status,403);
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block",extraHTTPHeaders:{"cf-access-jwt-assertion":access}});
  // Emulate edge assertion injection ONLY on this loopback origin. No real Access login.
  await context.route("**/*",async route=>{
   if(new URL(route.request().url()).origin!==origin)return route.abort();
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(30000);
  await page.goto(origin);await page.locator("#key").fill(good);
  await page.locator("#login button[type=submit]").click();
  await page.locator("#queue li").filter({hasText:expected.title+" — versão "+expected.version}).first().waitFor();
  assert.equal(await page.locator("#key").inputValue(),"");
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(await page.locator("button").filter({hasText:/aprovar|rejeitar|publicar|reservar/i}).count(),0);
  // Change live Auth state in the disposable database; same signed tokens must fail.
  await db.query("update auth.sessions set aal='aal1' where id=$1",[reviewer.sessionId]);
  try{
   await page.locator("#refresh").click();await page.locator("#login").waitFor({state:"visible"});
   assert.match(await page.locator("#status").textContent(),/Consulta indisponível/);
   assert.equal(await page.locator("#queue li").count(),0);
   assert.equal(await page.locator("#key").inputValue(),"");
   const blocked=await call(list);assert([403,409].includes(blocked.status));
  }finally{await db.query("update auth.sessions set aal=$1 where id=$2",[original,reviewer.sessionId]);}
  await page.locator("#key").fill(cross);await page.locator("#login button[type=submit]").click();
  await page.locator("#login").waitFor({state:"visible"});assert.equal(await page.locator("#queue li").count(),0);
  await page.locator("#key").fill(good);await page.locator("#login button[type=submit]").click();
  await page.locator("#queue li").filter({hasText:expected.title+" — versão "+expected.version}).first().waitFor();
  await page.locator("#exit").click();assert.match(await page.locator("#status").textContent(),/não foi revogada/);
  assert.equal(await page.locator("#queue li").count(),0);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  await page.reload();assert.equal(await page.locator("#key").inputValue(),"");
  assert.equal(await receiptCount(r.id),0);
  await context.close();
  console.log("PRIVATE_BROWSER_WORKER_PG_OK: Chromium, workerd, signed identities, persistent registry, live session downgrade, no mutations, local exit");
 }catch(e){
  // Never emit arbitrary worker output or a token, even though all credentials are synthetic.
  console.error("03G.7G.2 fixture diagnostic markers:",log.split("\n").filter(x=>x.includes("fixture blocked at")).slice(-8).join("\n"));
  throw spawnError||e;
 }finally{
  if(browser)await browser.close();
  if(child?.pid&&!ended){try{process.kill(-child.pid,"SIGTERM");}catch{}for(let i=0;i<30&&!ended;i++)await delay(100);try{process.kill(-child.pid,"SIGKILL");}catch{}}
  if(written)unlinkSync(generated);
  if(installed)await transaction(db,`do $gate$ begin
   if current_database()<>'lcm_local_increment' or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
    or not pg_try_advisory_xact_lock(306,614) then raise exception 'browser destination unavailable'; end if;
   end $gate$;
   drop function lcm_browser_fixture.read_identity(uuid,uuid);
   drop schema lcm_browser_fixture;
   drop role lcm_browser_link_login,lcm_browser_grant_login,lcm_browser_identity_login;`);
 }
};
