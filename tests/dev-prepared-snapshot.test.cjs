"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {seal,openSnapshot}=require("../tools/content-review/dev-prepared-snapshot.cjs"),{assemble}=require("../tools/migration/prepare-dev-snapshot.cjs"),{FILES}=require("../tools/migration/audit-institutional.cjs");
const fixture=require("../tools/admin-center/fixtures.js");
const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const bytes=x=>Buffer.from(JSON.stringify(x,null,2)+"\n");
function setup(){
 const data=structuredClone(fixture.data),raw=Object.fromEntries(Object.entries(FILES).map(([k,p])=>[p,bytes(data[k])]));
 raw["scripts/public-assets.json"]=bytes(png);
 const plan={files:Object.fromEntries(Object.entries(raw).map(([p,b])=>[p,blob(b)]))};
 return {data,raw,plan,read:p=>raw[p],preparedPublications:bytes(data.publications),migrate:()=>({proposedRows:data.publications})};
}
test("private assembly accepts only byte-pinned sources and identical prepared publications",()=>{
 const x=setup(),s=assemble(x);assert.equal(s.environment,"development");assert.equal(s.schema,"three-domains-v1");assert.equal(s.data.publications.length,x.data.publications.length);
 assert.throws(()=>assemble({...x,preparedPublications:Buffer.from("[]")}),/PREPARED_PUBLICATIONS_MISMATCH/);
 assert.throws(()=>assemble({...x,read:p=>p===FILES.intro?Buffer.from("{}"):x.read(p)}),/PINNED_BLOB_MISMATCH/);
});
test("digest must be externally pinned; modifications and wrong namespace rejected",()=>{
 const s=seal({data:fixture.data,assets});const r=openSnapshot({raw:bytes(s),expectedDigest:s.snapshotDigest});
 assert.equal(r.snapshotDigest,s.snapshotDigest);const first=r.read();first.data.intro.pt="changed";assert.notEqual(r.read().data.intro.pt,"changed");
 for(const bad of [{...s,environment:"production-candidate"},{...s,data:{...s.data,intro:{...s.data.intro,pt:"changed"}}},{...s,repository:"other/repo"},{...s,extra:true}])assert.throws(()=>openSnapshot({raw:bytes(bad),expectedDigest:s.snapshotDigest}),/DEV_SNAPSHOT_UNCONFIRMED/);
 assert.throws(()=>openSnapshot({raw:bytes(s),expectedDigest:"a".repeat(64)}),/DEV_SNAPSHOT_UNCONFIRMED/);
});
test("IC students remain without domain; image inventory and invalid data rejected",()=>{
 const s=seal({data:fixture.data,assets});assert.ok(s.data.ic.students.every(x=>!Object.hasOwn(x,"domain_id")));
 const bad=structuredClone(fixture.data);bad.ic.students[0].domain_id=2;assert.throws(()=>seal({data:bad,assets}));
 assert.throws(()=>seal({data:fixture.data,assets:{...assets,news:["missing.png"]}}));
});
