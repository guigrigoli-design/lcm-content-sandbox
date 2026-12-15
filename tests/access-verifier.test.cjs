"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {createAccessVerifier}=require("../tools/content-review/dev-integration/access-verifier.cjs");
const vectors=import("./integration/access-vectors.mjs");
async function setup(){
 const v=await vectors,k=await v.key("RS256","access-primary"),f=v.fixture([k]);
 return {...v,...f,k};
}
const deny=p=>assert.rejects(p,/^Error: ACCESS_UNAVAILABLE$/);
test("03G.7F.2 real Access RS256 signature and private boundary, independent bearer",async()=>{
 const v=await vectors;assert.deepEqual(await v.exerciseAccessRuntime(),{algorithm:"RS256",privateBoundary:true,rotation:true,separateBearer:true});
});
test("03G.7F.2 signed application claims reject wrong audience, issuer, token class and non-human credentials",async()=>{
 const f=await setup();
 for(const extra of [{iss:"https://other.invalid"},{aud:f.audience},{aud:[]},{aud:["b".repeat(64)]},{aud:[f.audience,"b".repeat(64)]},
  {type:"org"},{type:undefined},{sub:""},{sub:undefined},{email:undefined},{email:"no-email"},{common_name:"service.access"},
  {service_token_id:"synthetic"},{service_token_status:true},{iat:f.stamp/1000+1},{exp:f.stamp/1000},{exp:f.stamp/1000+3601},{nbf:f.stamp/1000+1}])
  await deny(f.verifyToken(await f.sign(f.k,f.claims(extra))));
 await deny(f.verifyToken(await f.sign(f.k,f.supabaseClaims())));
 const result=await f.verifyToken(await f.sign(f.k,f.claims({role:"administrator",groups:["admin"]})));
 assert.deepEqual(result,{accessSubject:f.id(30),expiresAt:f.stamp+300000});assert(Object.isFrozen(result));
});
test("03G.7F.2 signature tampering, wrong key, header confusion and malformed encodings",async()=>{
 const f=await setup(),good=await f.sign(f.k,f.claims()),parts=good.split(".");
 await deny(f.verifyToken(parts.slice(0,2).join(".")+"."+f.b64(new Uint8Array(256))));
 const wrong=await f.key("RS256",f.k.kid);await deny(f.verifyToken(await f.sign(wrong,f.claims())));
 for(const h of [{alg:"none",kid:f.k.kid},{alg:"HS256",kid:f.k.kid},{alg:"ES256",kid:f.k.kid},{alg:"RS256",kid:"unknown"},{alg:"RS256",kid:f.k.kid,jku:"https://other.invalid"},{alg:"RS256",kid:f.k.kid,crit:["x"],x:true}])
  await deny(f.verifyToken(await f.sign(f.k,f.claims(),h)));
 for(const t of [null,"",good+".",good.replace(".","=."),"a.e30.AA","x".repeat(16385)])await deny(f.verifyToken(t));
 const duplicate=JSON.stringify(f.claims()).replace('"type":"app"','"type":"org","type":"app"');
 await deny(f.verifyToken(await f.sign(f.k,duplicate)));
});
test("03G.7F.2 key snapshot integrity, rotation, provider failure and expiry during verification",async()=>{
 const f=await setup(),token=await f.sign(f.k,f.claims()),j=f.k.jwk;
 await f.verifyToken(token);await f.verifyToken(token);assert.equal(f.state.reads,2);
 for(const keys of [[],[j,j],[{...j,d:"PRIVATE"}],[{...j,k:"SECRET"}],[{...j,use:"enc"}],[{...j,alg:"ES256"}],[{...j,n:"AQ"}]]){
  f.state.keys=keys;await deny(f.verifyToken(token));
 }
 f.state.keys=[j];f.state.issuer="https://other.invalid";await deny(f.verifyToken(token));
 f.state.issuer=f.issuer;const replacement=await f.key("RS256","next");f.state.keys=[replacement.jwk];
 await deny(f.verifyToken(token));await f.verifyToken(await f.sign(replacement,f.claims()));
 await deny(createAccessVerifier({...f.config,loadKeys:async()=>{throw Error("PRIVATE");}}).verifyToken(token));
 const late=createAccessVerifier({...f.config,loadKeys:async()=>{f.state.now=f.stamp+300000;return {issuer:f.issuer,keys:[j]};}});
 await deny(late.verifyToken(token));
});
test("03G.7F.2 header-only admission refuses cookie, email hint, duplicate assertion and hosted mode",async()=>{
 const f=await setup(),token=await f.sign(f.k,f.claims());
 assert.equal(await f.verifyAdmission(f.request("/",token)),true);
 for(const headers of [{Cookie:"CF_Authorization="+token},{"cf-access-authenticated-user-email":"synthetic@example.invalid"},{Authorization:"Bearer "+token},{"cf-access-jwt-assertion":token+", "+token}])
  assert.equal(await f.verifyAdmission(f.request("/",null,{headers})),false);
 for(const patch of [{mode:"production"},{expectedIssuer:"https://team.cloudflareaccess.com"},{expectedAudience:"b".repeat(64)},{loadKeys:null}])
  assert.throws(()=>createAccessVerifier({...f.config,...patch}),/^Error: ACCESS_UNAVAILABLE$/);
});
