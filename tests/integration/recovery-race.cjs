"use strict";
const assert=require("node:assert/strict");
const {randomUUID,createHash}=require("node:crypto");
const hash=text=>createHash("sha256").update(text).digest("hex");
module.exports=async function recoveryRace(pools,owner,other){
  const {writerQuery,readerQuery}=pools;
  const call=async(sql,params)=>(await writerQuery(sql,params)).rows[0].result;
  const history="select lcm_admin_drafts.recovery_history($1,$2) as result";
  const save="select lcm_admin_drafts.save($1,$2,$3,$4,$5,$6,$7,$8) as result";
  const recover="select lcm_admin_drafts.recover($1,$2,$3,0,$4,$5,$6,$7,$8::jsonb) as result";
  const path="data_researchers.json",first="1".repeat(40),second="2".repeat(40),third="3".repeat(40);
  const source=randomUUID(),before='[{"name":"A"}]',after='[{"name":"A"},{"name":"B"}]';
  const original=await call(save,[...owner,source,0,first,path,before,hash(before)]);
  assert.equal(original.status,"saved");
  const origin={id:source,version:1,contentDigest:hash(before),baseSha:first,lifecycleRevision:0,status:"draft",
    comparison:hash("comparison"),selections:["researchers|1|name|-|conflict|apply"]};
  const copy=(meta,who=owner,base=second,body=after)=>
    call(recover,[...who,randomUUID(),base,path,body,hash(body),JSON.stringify(meta)]);
  await assert.rejects(writerQuery("select * from lcm_admin_drafts.recoveries",[]),/UNCONFIRMED/);
  await assert.rejects(readerQuery(history,owner),/UNCONFIRMED/);
  assert.equal((await copy(origin,other)).status,"conflict");
  for(const override of [{lifecycleRevision:1},{version:2},{status:"pending"},{contentDigest:hash("bad")},{extra:"text"}])
    assert.equal((await copy({...origin,...override})).status,"conflict");
  for(const value of ["researchers|1|name|-|linked|apply","researchers|1|name|-|conflict|keep","comment"])
    assert.equal((await copy({...origin,selections:[value]})).status,"invalid");
  const race=await Promise.all([copy(origin),copy(origin)]);
  assert.deepEqual(race.map(x=>x.status).sort(),["duplicate","saved"]);
  const target=race.find(x=>x.status==="saved").id;
  const list=await call("select lcm_admin_drafts.list($1,$2) as result",owner);
  assert.deepEqual(list.drafts.map(x=>x.id).sort(),[source,target].sort());
  const version2=after.replace('"B"','"C"');
  assert.equal((await call(save,[...owner,target,1,second,path,version2,hash(version2)])).version,2);
  assert.equal((await copy(origin)).status,"duplicate");
  const next={...origin,id:target,version:2,contentDigest:hash(version2),baseSha:second,
    comparison:hash("next"),selections:["researchers|2|name|-|compatible|apply"]};
  assert.equal((await copy(next,owner,third,version2)).status,"saved");
  const {links}=await call(history,owner);
  assert.equal(links.length,2);
  assert.equal(links[0].target,links[1].source);
  assert.deepEqual(links[0].targetVersions,links[1].sourceVersions);
  assert.deepEqual(links[0].targetVersions.map(x=>x.version),[1,2]);
  assert.deepEqual(links[0].selections,origin.selections);
  assert.equal(links[1].version,2);
  assert.deepEqual((await call(history,other)).links,[]);
  assert(!JSON.stringify(links).includes(source));
  console.log("RECOVERY_RACE_OK: isolated owners, one winner, no orphan, linked v1 and v2");
};
