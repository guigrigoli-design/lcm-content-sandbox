"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {page,editor}=require("../tools/admin-center/polish-interface.cjs"),{composeDev}=require("../tools/migration/compose-admin-dev.cjs");
const read=p=>fs.readFileSync(path.resolve(__dirname,"..",p),"utf8");
test("presentation transform preserves every ID and locked root on composed DEV",()=>{
 const html='<html><head></head><body><main><div id="authorized"><p>Identidade e perfil validados. O painel de projetos científicos ainda não está disponível nesta revisão. O MFA é opcional para pesquisadores.</p></div></main><script src="js/auth-dev-page.js"></script></body></html>';
 const controller='let inviteEpoch=0,profilesEpoch=0;\n$("optional-mfa").hidden=s.profile?.role==="administrator";\nconst controller=createLcmAuthController(client,render);';
 const r=composeDev({html,controller,fragment:read("tools/admin-center/institutional-panel.html"),editor:read("tools/admin-center/editor.js"),digest:"a".repeat(64)});
 const p=page(r.html,{host:true}),e=editor(r.editor);
 assert(p.includes('<div id="institutional-admin" hidden inert>'));assert(p.includes('<div id="connected-work" hidden inert>'));assert(p.includes("Central Administrativa — DEV"));assert(p.includes('id="connected-rehearse" type="button" disabled'));assert(!p.includes("simulation-submit")&&!p.includes("institutional-local-client.js"));assert(p.includes("Não são gravadas no servidor"));assert(e.includes("LCMInstitutionalDevClient.create")&&e.includes("DEV_ONLY"));assert.doesNotThrow(()=>new Function(e));assert.throws(()=>page(p,{host:true}),/UI_ANCHOR_CHANGED/);
});
