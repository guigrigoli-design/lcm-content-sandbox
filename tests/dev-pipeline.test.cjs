"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {composeDev}=require("../tools/migration/compose-admin-dev.cjs"),{createWorker}=require("../tools/dev-worker/runtime.cjs"),{seal}=require("../tools/content-review/dev-prepared-snapshot.cjs"),fixture=require("../tools/admin-center/fixtures.js"),client=require("../tools/admin-center/institutional-dev-client.js");
const root=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p),"utf8");
const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]])),s=seal({data:fixture.data,assets});
test("DEV composition uses reviewed overlay anchors, no local writer or simulation scripts",()=>{
 const html='<html><head></head><body><main></main><script src="js/auth-dev-page.js"></script></body></html>';
 const controller='let inviteEpoch=0,profilesEpoch=0;\n$("optional-mfa").hidden=s.profile?.role==="administrator";\nconst controller=createLcmAuthController(client,render);';
 const r=composeDev({html,controller,fragment:read("tools/admin-center/institutional-panel.html"),editor:read("tools/admin-center/editor.js"),digest:s.snapshotDigest});
 assert.ok(r.html.includes("Central Administrativa — DEV"));assert.ok(r.html.includes("dev-client.js"));assert.ok(!r.html.includes("connected-draft.js")&&!r.html.includes("institutional-local-client.js"));
 assert.ok(r.controller.includes("environment==='development'"));assert.ok(r.editor.includes("LCMInstitutionalDevClient.create"));assert.ok(r.baseline.includes(s.snapshotDigest));
 assert.doesNotThrow(()=>new Function(r.editor));assert.doesNotThrow(()=>new Function(r.controller));
});
test("Worker routes are explicit, fail closed without configuration, no fallback for API",async()=>{
 const w=createWorker(s),origin="https://lcm-eceme-dev.guigrigoli.workers.dev";let calls=0;const env={ASSETS:{fetch:async()=>{calls++;return new Response("synthetic");}}};
 assert.equal((await w.fetch(new Request("https://cienciasmilitares.org/"),env)).status,404);
 assert.equal((await w.fetch(new Request(origin+"/api/admin/submit",{method:"POST"}),env)).status,404);
 assert.equal((await w.fetch(new Request(origin+"/api/admin/snapshot",{method:"POST"}),env)).status,503);assert.equal(calls,0);
 assert.equal(await (await w.fetch(new Request(origin+"/"),env)).text(),"synthetic");assert.equal(calls,1);
});
test("DEV browser client binds canonical snapshot digest and denies altered content",async()=>{
 const calls=[],token="a.b.c";let reply={...s,writeEnabled:false,deployEnabled:false};
 const c=client.create({mode:"development",expectedDigest:s.snapshotDigest,getToken:async()=>token,request:async(url,opt)=>{calls.push(url);return new Response(JSON.stringify({ok:true,data:reply}),{headers:{"Content-Type":"application/json"}});}});
 const loaded=await c.load();assert.equal(loaded.sha,s.snapshotDigest);assert.deepEqual(loaded.center.snapshot(),s.data);c.reset();
 reply={...reply,data:{...s.data,intro:{...s.data.intro,pt:"Changed"}}};await assert.rejects(c.load(),/INVALID_SNAPSHOT/);assert.equal(c.current(),null);assert.deepEqual(calls,["/api/admin/snapshot","/api/admin/snapshot"]);
});
