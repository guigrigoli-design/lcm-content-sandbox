"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{enabled,classify,statusCategory}=require("../tests/integration/locked-browser-diagnostics.cjs");
test("03G.8N.1 diagnostics refuse hosted targets and classify without retaining URL content",()=>{assert(!enabled({PGHOST:"remote"}));assert.equal(classify("http://127.0.0.1:18771/console?secret=fixture"),"/console");assert.equal(classify("https://example.invalid/private/token"),"other");assert.equal(statusCategory(409),409);assert.equal(statusCategory(999),"other");});
