"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const ui=require("../tools/admin-center/lifecycle-ui-local.cjs"),polish=require("../tools/admin-center/polish-interface.cjs"),read=p=>fs.readFileSync(path.join(__dirname,"../tools/admin-center",p),"utf8");
test("local lifecycle transforms compile, with no lifecycle controls in original hosted fragment",()=>{for(const js of [ui.editor(polish.editor(read("editor.js"))),ui.client(read("institutional-local-client.js")),ui.transport(read("connected-client.js"))])assert.doesNotThrow(()=>new Function(js));assert(!read("institutional-panel.html").includes("life-list"));});
