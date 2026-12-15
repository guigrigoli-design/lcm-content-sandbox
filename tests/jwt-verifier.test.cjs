"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createJwtVerifier}=require("../tools/content-review/institutional-identity/jwt-verifier.cjs");
const vectors=import("./integration/jwt-vectors.mjs");
const setup=async()=>{
 const v=await vectors,ec=await v.key("ES256","ec-primary"),rsa=await v.key("RS256","rsa-primary"),f=v.fixture([ec,rsa]);
 return {...v,...f,ec,rsa};
};
const deny=fn=>assert.rejects(fn,/^Error: JWT_UNAVAILABLE$/);
test("03G.7B real ES256 and RS256 signatures, rotation and authoritative profile integration",async()=>{
 const v=await vectors;assert.deepEqual(await v.exerciseRuntime(),{algorithms:["ES256","RS256"],rotation:true,identity:true});
});
test("03G.7B signature, algorithm and key confusion fail closed",async()=>{
 const f=await setup(),token=await f.sign(f.ec),other=await f.key("ES256","ec-primary");
 const parts=token.split(".");
 await deny(()=>f.verify(parts[0]+"."+parts[1]+"."+f.b64(new Uint8Array(64))));
 await deny(async()=>f.verify(await f.sign(other)));
 for(const h of [{alg:"none",kid:f.ec.kid},{alg:"HS256",kid:f.ec.kid},{alg:"RS256",kid:f.ec.kid},
  {alg:"ES256",kid:f.rsa.kid},{alg:"ES256",kid:"missing"},{alg:"ES256"},{alg:"ES256",kid:f.ec.kid,jku:"https://other.invalid"},
  {alg:"ES256",kid:f.ec.kid,crit:["x"],x:true},{alg:"ES256",kid:f.ec.kid,typ:"at+jwt"}])
  await deny(async()=>f.verify(await f.sign(f.ec,f.claims(),h)));
 const narrow=createJwtVerifier({...f.config,allowedAlgorithms:["RS256"]});await deny(()=>narrow(token));
});
test("03G.7B strict issuer audience token class identity session MFA and temporal checks",async()=>{
 const f=await setup();
 for(const c of [{iss:"https://other.invalid/auth/v1"},{aud:"anon"},{aud:["authenticated"]},{role:"service_role"},
  {aal:"aal1"},{is_anonymous:true},{is_anonymous:undefined},{sub:"not-uuid"},{session_id:undefined},{session_id:"not-uuid"},
  {exp:f.stamp/1000},{exp:f.stamp/1000+901},{iat:f.stamp/1000+1},{iat:undefined},{iat:"1800000000"},
  {exp:1800000000.5},{nbf:f.stamp/1000+1},{nbf:null},{exp:Number.MAX_SAFE_INTEGER}])
  await deny(async()=>f.verify(await f.sign(f.ec,f.claims(c))));
 const token=await f.sign(f.ec);await f.verify(token);
 const late=createJwtVerifier({...f.config,loadKeys:async()=>{f.state.now=f.stamp+300000;return {issuer:f.issuer,keys:f.state.keys};}});
 await deny(()=>late(token));
});
test("03G.7B malformed encodings and duplicate JSON keys rejected even when signed",async()=>{
 const f=await setup(),good=await f.sign(f.ec);
 for(const t of ["",good+".",good.replace(".","=."),good.replace(".",".."),"x".repeat(16385),"e30.e30.A","a.e30.AA",
  good.replace(/^[^.]+/,"_w")])await deny(()=>f.verify(t));
 const c=f.claims(),h={alg:"ES256",kid:f.ec.kid};
 const dup=JSON.stringify(c).replace('"aal":"aal2"','"aal":"aal1","aal":"aal2"');
 const escaped=JSON.stringify(c).replace('"aal":"aal2"',String.raw`"aal":"aal1","a\u0061l":"aal2"`);
 const nested=JSON.stringify(c).slice(0,-1)+',"user_metadata":{"role":"author","role":"reviewer"}}';
 for(const raw of [dup,escaped,nested])await deny(async()=>f.verify(await f.sign(f.ec,raw,h)));
 await deny(async()=>f.verify(await f.sign(f.ec,c,'{"alg":"none","alg":"ES256","kid":"ec-primary"}')));
});
test("03G.7B trusted key snapshot refresh, revocation, malformed or private key rejection",async()=>{
 const f=await setup(),token=await f.sign(f.ec),original=[...f.state.keys],readBefore=f.state.reads;
 await f.verify(token);await f.verify(token);assert.equal(f.state.reads,readBefore+2);
 for(const keys of [[],[original[0],original[0]],[{...original[0],d:"PRIVATE"}],[{...original[0],alg:"RS256"}],
  [{...original[0],use:"enc"}],[{...original[0],key_ops:["sign"]}],[{...original[0],crv:"P-384"}],
  [{...original[0],x:"AA"}],Array.from({length:17},(_,i)=>({...original[0],kid:"key"+i}))]){
  f.state.keys=keys;await deny(()=>f.verify(token));
 }
 f.state.keys=original;f.state.issuer="https://other.invalid/auth/v1";await deny(()=>f.verify(token));
 f.state.issuer=f.issuer;const replacement=await f.key("ES256","ec-next");f.state.keys=[replacement.jwk];
 await deny(()=>f.verify(token));await f.verify(await f.sign(replacement));
 await deny(()=>createJwtVerifier({...f.config,loadKeys:async()=>{throw Error("PRIVATE_PROVIDER_DETAIL");}})(token));
});
test("03G.7B local-only activation and no symmetric fallback",async()=>{
 const f=await setup();
 for(const c of [{mode:"production"},{expectedIssuer:"https://project.supabase.co/auth/v1"},{allowedAlgorithms:["HS256"]},
  {allowedAlgorithms:["ES256","ES256"]},{allowedAlgorithms:[]},{loadKeys:null},{maxLifetimeSeconds:86400}])
  assert.throws(()=>createJwtVerifier({...f.config,...c}),/^Error: JWT_UNAVAILABLE$/);
 const p=await f.verify(await f.sign(f.ec,f.claims({user_metadata:{role:"administrator"},app_metadata:{role:"issuer"},email:"private@example.invalid"})));
 assert.deepEqual(Object.keys(p).sort(),["aal","expiresAt","sessionId","userId"]);assert(Object.isFrozen(p));
});

test("03G.7B JWKS wire normalization omits absent workerd dictionary fields, never private values",async()=>{
 const f=await setup(),token=await f.sign(f.ec);
 const native={...f.ec.jwk,d:undefined,n:undefined,e:undefined,k:undefined};
 f.state.keys=[native];await deny(()=>f.verify(token));
 f.state.keys=[JSON.parse(JSON.stringify(native))];await f.verify(token);
 f.state.keys=[JSON.parse(JSON.stringify({...native,d:"PRIVATE"}))];await deny(()=>f.verify(token));
 f.state.keys=[JSON.parse(JSON.stringify({...native,k:"SECRET"}))];await deny(()=>f.verify(token));
});
