"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
test("runtime lock is byte-pinned and registry-only",()=>{
 const root=path.join(__dirname,"../tools/runtime-deps"),b=fs.readFileSync(path.join(root,"package-lock.json")),lock=JSON.parse(b),pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json")));
 assert.equal(createHash("sha256").update(b).digest("hex"),"b693db880731390d798f8a5b99f956822f475e3e04f133ab52d855d929d59fae");
 assert.equal(lock.lockfileVersion,3);assert.deepEqual(lock.packages[""].dependencies,pkg.dependencies);assert.equal(lock.packages["node_modules/pg"].version,"8.16.3");
 assert.equal(Object.keys(lock.packages).length,15);
 for(const [k,v] of Object.entries(lock.packages)){if(!k)continue;assert.match(k,/^node_modules\/[a-z0-9-]+$/);const n=k.slice("node_modules/".length);assert.equal(v.resolved,"https://registry.npmjs.org/"+n+"/-/"+n+"-"+v.version+".tgz");assert.match(v.integrity,/^sha512-[A-Za-z0-9+/]{86}==$/);assert.ok(!v.link&&!v.hasInstallScript);}
});
