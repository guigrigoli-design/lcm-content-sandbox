"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const ui=require("../tools/admin-center/review-ui-local.cjs"),polish=require("../tools/admin-center/polish-interface.cjs"),read=p=>fs.readFileSync(path.join(__dirname,"../tools/admin-center",p),"utf8");
test("review-only transforms compile without modifying frozen source or hosted panel",()=>{for(const js of [ui.editor(polish.editor(read("editor.js"))),ui.client(read("institutional-local-client.js")),ui.transport(read("connected-client.js")),ui.fixture(read("institutional-fixture.js"))])assert.doesNotThrow(()=>new Function(js));assert(!read("institutional-panel.html").includes("queue-submit"));});
