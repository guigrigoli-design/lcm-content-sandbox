"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{verifyPng,gitBlob}=require("../tools/migration/verify-local.cjs");
const good=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=","base64");
test("Git blob hashing is compatible with Git",()=>assert.equal(gitBlob(Buffer.from("hello\n")),"ce013625030ba8dba906f756967f9e9ca394464a"));
test("PNG rejects invalid signature",()=>assert.throws(()=>verifyPng(Buffer.alloc(64)),/PNG_SIGNATURE/));
test("PNG rejects truncated chunks",()=>assert.throws(()=>verifyPng(good.subarray(0,good.length-3)),/PNG_/));
test("PNG rejects invalid chunk CRC",()=>{const damaged=Buffer.from(good);damaged[19]^=1;assert.throws(()=>verifyPng(damaged),/PNG_CRC/);});

test("PNG accepts intact chunk structure",()=>assert.doesNotThrow(()=>verifyPng(good)));
