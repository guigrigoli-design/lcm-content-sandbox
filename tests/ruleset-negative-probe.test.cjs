"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
// Intentional failure restricted to the exact synthetic test branch.
// On any other branch this test is inert. No network or credentials involved.
test("ruleset negative control rejects the synthetic probe branch",()=>{
 const ref=process.env.GITHUB_HEAD_REF||process.env.GITHUB_REF_NAME||"";
 assert.notEqual(ref,"dev/ruleset-negative","Intentional CI failure for required-check enforcement probe");
});
