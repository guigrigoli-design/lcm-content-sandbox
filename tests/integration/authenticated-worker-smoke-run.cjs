"use strict";
const assert=require("node:assert/strict"),{setTimeout:delay}=require("node:timers/promises");
const origin="http://127.0.0.1:18766",id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const list={action:"list",page:"received"},read={action:"read",page:"history",id:id(10),mandate:id(11),attempt:id(12)};
async function run(){
 let ready=false;
 for(let i=0;i<60;i++){try{const r=await fetch(origin,{signal:AbortSignal.timeout(1000)});if(r.ok&&await r.text()==="READY"){ready=true;break;}}catch{}await delay(1000);}
 assert(ready,"LOCAL_WORKER_NOT_READY");
 async function call(command=list,{token="reviewer",headers={},path="/console",method="POST",raw}={}){
  const h={Origin:origin,Authorization:"Bearer "+token,"Content-Type":"application/json",...headers};
  for(const k of Object.keys(h))if(h[k]===null)delete h[k];
  const r=await fetch(origin+path,{method,headers:h,...(method==="POST"?{body:raw??JSON.stringify(command)}:{}),redirect:"manual",signal:AbortSignal.timeout(5000)});
  const body=await r.json();
  assert.equal(r.headers.get("cache-control"),"no-store");assert.equal(r.headers.get("access-control-allow-origin"),null);
  assert.equal(r.headers.get("set-cookie"),null);assert.equal(r.headers.get("x-content-type-options"),"nosniff");
  return {status:r.status,body};
 }
 const author=await call({action:"list",page:"mine"},{token:"author"});
 assert.equal(author.status,200);assert.equal(author.body.items[0].id,id(10));assert(!("mandate" in author.body.items[0]));
 const reviewer=await call();assert.equal(reviewer.status,200);assert.equal(reviewer.body.items[0].mandate,id(11));
 assert.equal((await call(read)).body.result.state,"confirmed");
 assert.equal((await call(read,{token:"author"})).status,409);
 assert.equal((await call(list,{token:"revoked"})).status,409);
 assert.equal((await call(list,{token:"wrong"})).status,409);
 assert.equal((await call({...read,id:id(99)})).status,409);
 assert.equal((await call({...list,role:"issuer"})).status,400);
 for(const action of ["open","save","write","logout"])assert.equal((await call({action,page:"received"})).status,403);
 for(const headers of [{Origin:"https://other.invalid"},{Origin:null},{Cookie:"test=1"},{Authorization:null},{"Sec-Fetch-Site":"cross-site"}])
  assert.equal((await call(list,{headers})).status,403);
 assert.equal((await call(list,{headers:{"Content-Type":"text/plain"}})).status,415);
 assert.equal((await call(list,{headers:{"Content-Encoding":"gzip"}})).status,415);
 assert.equal((await call(list,{raw:"{"})).status,400);
 assert.equal((await call(list,{raw:"x".repeat(8193)})).status,413);
 assert.equal((await call(list,{path:"/console?credential=forbidden"})).status,404);
 assert.equal((await call(list,{method:"OPTIONS"})).status,405);
 const mixed=await Promise.all(Array.from({length:12},(_,i)=>i%2?call():call({action:"list",page:"mine"},{token:"author"})));
 for(let i=0;i<mixed.length;i++){assert.equal(mixed[i].status,200);assert.equal("mandate" in mixed[i].body.items[0],i%2===1);}
 const cryptographic=await fetch(origin+"/jwt-selftest",{redirect:"error",signal:AbortSignal.timeout(30000)});
 assert.equal(cryptographic.status,200);assert.equal(cryptographic.headers.get("cache-control"),"no-store");
 assert.deepEqual(await cryptographic.json(),{algorithms:["ES256","RS256"],rotation:true,identity:true});
 console.log("PASS | JWT_CRYPTO_WORKERD | ES256, RS256, removed key and authoritative identity");
 const access=await fetch(origin+"/access-selftest",{redirect:"error",signal:AbortSignal.timeout(30000)});
 assert.equal(access.status,200);assert.equal(access.headers.get("cache-control"),"no-store");
 assert.deepEqual(await access.json(),{algorithm:"RS256",privateBoundary:true,rotation:true,separateBearer:true});
 console.log("PASS | ACCESS_CRYPTO_WORKERD | private boundary, RS256, audience, key rotation, separate bearer");
 console.log("PASS | AUTHENTICATED_WORKERD_BOUNDARY | scoped reads, denied mutations, origin and size, parallel role isolation");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
