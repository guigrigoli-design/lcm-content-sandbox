"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{resolve,relative,dirname}=require("node:path"),{createHash}=require("node:crypto");
const m=require("../docs/03g7f-selective-integration.json");
const snapshot=require("../docs/03g7e-dev-catalog-fingerprints.json");
const root=resolve(__dirname,"..");
const entries=Object.assign({},m.serverCandidates,m.sharedValidator,m.privateAssets,m.dependencyReference);
test("03G.7F selective inventory pins existing candidate files and blocks deployment",()=>{
 assert.equal(m.state,"planning-only");assert.equal(m.deployment,"blocked");
 assert.equal(Object.keys(entries).length,19);
 for(const [p,expected] of Object.entries(entries)){
  assert.match(expected,/^[a-f0-9]{40}$/);
  const data=readFileSync(resolve(root,p));
  assert.equal(createHash("sha1").update("blob "+data.length+"\0").update(data).digest("hex"),expected,p);
 }
 assert.notEqual(m.siteBuild["js/content-safety.js"],m.sharedValidator["js/content-safety.js"]);
 assert(m.requiredBeforeHosted.includes("explicit-write-authorization"));
 assert(m.requiredBeforeHosted.includes("independent-review"));
});
test("03G.7F literal server dependencies stay inside the candidate inventory",()=>{
 for(const p of Object.keys(m.serverCandidates)){
  const code=readFileSync(resolve(root,p),"utf8");
  for(const match of code.matchAll(/(?:require\(\s*|from\s+|import\s*)["']([^"']+)["']/g)){
   const dep=match[1];
   if(dep.startsWith(".")){
    const target=relative(root,resolve(root,dirname(p),dep)).replaceAll("\\","/");
    assert(Object.hasOwn(entries,target),p+" -> "+target);
   }else assert(m.builtins.includes(dep),p+" -> "+dep);
  }
 }
 const html=readFileSync(resolve(root,"tools/admin-center/persistent/index.html"),"utf8");
 assert(html.includes('href="/review.css"')&&html.includes('src="/start.mjs"'));
 assert(Object.keys(m.privateAssets).every(p=>p.startsWith("tools/admin-center/")));
 assert(Object.keys(entries).every(p=>!p.startsWith("tests/")&&!p.startsWith("docs/")&&!p.endsWith(".sql")));
});
test("03G.7E snapshot contains 21 historical DEV fingerprints without individual data",()=>{
 assert.equal(snapshot.postgresVersion,170012);
 for(const [group,count] of [["routines",15],["policies",3],["index",1],["triggers",2]]){
  assert.equal(Object.keys(snapshot[group]).length,count);
  assert(Object.values(snapshot[group]).every(x=>/^[a-f0-9]{64}$/.test(x)));
 }
});
