"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {verify}=require("../tools/migration/verify-transfer.cjs"),m=require("../tools/migration/transfer-manifest.json");
function setup(){const s=new Map(Object.entries(m.groups).filter(([k])=>k!=="targetAnchors").flatMap(([,v])=>v.map(x=>[x.path,x.blob]))),t=new Map(m.groups.targetAnchors.map(x=>[x.path,x.blob]));return {source:p=>s.get(p),target:p=>t.get(p)};}
test("pinned inventory accepts exact trees without enabling deployment",()=>{const r=verify(m,setup());assert.equal(r.deployEnabled,false);assert.equal(r.groups.browser,m.groups.browser.length);});
test("reject missing or changed source and target",()=>{const d=setup();assert.throws(()=>verify(m,{...d,source:()=>null}),/BLOB_MISMATCH/);assert.throws(()=>verify(m,{...d,target:()=>null}),/BLOB_MISMATCH/);});
test("reject excluded fixtures and traversal",()=>{for(const item of [m.groups.excluded[0],{path:"../x",blob:"a".repeat(40)}]){const n=structuredClone(m);n.groups.browser.push(item);const d=setup();assert.throws(()=>verify(n,{...d,source:p=>p===item.path?item.blob:d.source(p)}));}});
