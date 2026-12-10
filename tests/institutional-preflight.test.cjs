"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {audit,FILES}=require("../tools/migration/audit-institutional.cjs"),f=require("../tools/admin-center/fixtures.js");
const read=file=>Buffer.from(JSON.stringify(f.data[Object.keys(FILES).find(k=>FILES[k]===file)]));
const migrate=raw=>({proposedRows:JSON.parse(raw)});
test("preflight validates ten files without exporting records",()=>{const r=audit({read,assets:f.assets,migrate});assert.equal(r.valid,true);assert.equal(Object.keys(r.checks).length,10);assert.equal(r.writeEnabled,false);assert.equal(JSON.stringify(r).includes(f.data.ic.students[0].name),false);});
test("preflight rejects wrong approved source bytes",()=>{const r=audit({read,assets:f.assets});assert.equal(r.valid,false);assert.equal(r.checks.publications.error,"SOURCE_BLOB_MISMATCH");});
test("preflight rejects invalid file and asset baseline",()=>{assert.equal(audit({read:file=>file==="data_ic.json"?Buffer.from("{}"):read(file),assets:f.assets,migrate}).checks.ic.ok,false);assert.equal(audit({read,assets:{},migrate}).valid,false);});
