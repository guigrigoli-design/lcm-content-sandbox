// Synthetic keys and claims, generated in the current runtime. No credentials or network.
import verifier from "../../tools/content-review/institutional-identity/jwt-verifier.cjs";
import identity from "../../tools/content-review/institutional-identity/contract.cjs";
const {createJwtVerifier}=verifier,{createIdentityContract}=identity;
export const issuer="https://lcm-synthetic.invalid/auth/v1",stamp=1800000000000;
export const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
export const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const enc=x=>b64(new TextEncoder().encode(typeof x==="string"?x:JSON.stringify(x)));
const check=(v,label)=>{if(!v)throw Error("VECTOR_FAILED:"+label);};
export async function key(alg,kid){
 const ec=alg==="ES256";
 const pair=await crypto.subtle.generateKey(ec?{name:"ECDSA",namedCurve:"P-256"}:
  {name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 // Model the JSON JWKS wire representation, not workerd's native dictionary.
 // workerd#6892: exportKey can enumerate absent fields as undefined.
 // JSON serialization removes only those absent fields; real private members
 // remain visible to the strict verifier and must still be rejected.
 const exported=await crypto.subtle.exportKey("jwk",pair.publicKey);
 const jwk={...JSON.parse(JSON.stringify(exported)),kid,alg,use:"sig"};
 return {alg,kid,jwk,privateKey:pair.privateKey};
}
export function claims(extra={}){
 return {iss:issuer,aud:"authenticated",role:"authenticated",sub:id(1),session_id:id(2),
  aal:"aal2",is_anonymous:false,iat:stamp/1000-10,exp:stamp/1000+300,...extra};
}
export async function sign(k,c=claims(),h={alg:k.alg,kid:k.kid,typ:"JWT"}){
 const input=enc(h)+"."+enc(c),signature=await crypto.subtle.sign(k.alg==="ES256"?{name:"ECDSA",hash:"SHA-256"}:{name:"RSASSA-PKCS1-v1_5"},k.privateKey,new TextEncoder().encode(input));
 return input+"."+b64(signature);
}
export function fixture(keys){
 const state={keys:keys.map(k=>k.jwk),issuer,now:stamp,reads:0};
 const config={mode:"local-test",expectedIssuer:issuer,allowedAlgorithms:["ES256","RS256"],now:()=>state.now,
  loadKeys:async scope=>{check(scope.issuer===issuer,"key-scope");state.reads++;return {issuer:state.issuer,keys:state.keys};}};
 return {state,config,verify:createJwtVerifier(config)};
}
export async function denied(fn){
 try{await fn();}catch(e){check(e.message==="JWT_UNAVAILABLE"||e.message==="IDENTITY_UNAVAILABLE","generic-error");return;}
 throw Error("VECTOR_FAILED:unexpected-acceptance");
}
export async function exerciseRuntime(report=()=>{}){
 report("generate-ec");const ec=await key("ES256","ec-a");
 report("generate-rsa");const rsa=await key("RS256","rsa-b"),f=fixture([ec,rsa]);
 report("sign");const one=await sign(ec),two=await sign(rsa);
 for(const [label,token] of [["verify-es256",one],["verify-rs256",two]]){
  report(label);const a=await f.verify(token);
  check(Object.keys(a).sort().join(",")==="aal,expiresAt,sessionId,userId","projection");
  check(a.userId===id(1)&&a.sessionId===id(2)&&a.expiresAt===stamp+300000,"verified-claims");
 }
 report("negative-vectors");await denied(()=>f.verify(one.slice(0,one.lastIndexOf(".")+1)+b64(new Uint8Array(64))));
 await denied(async()=>f.verify(await sign(ec,claims({iss:"https://other.invalid/auth/v1"}))));
 await denied(async()=>f.verify(await sign(ec,claims({aal:"aal1"}))));
 report("rotation");f.state.keys=[rsa.jwk];await denied(()=>f.verify(one));await f.verify(two);
 f.state.keys=[ec.jwk,rsa.jwk];
 const row={userId:id(1),sessionId:id(2),role:"researcher",domainId:1,active:true,aal:"aal2",
  createdAt:stamp-100000,refreshedAt:stamp-1000,cutoff:null,notAfter:null,sessionCount:1,deleted:false,anonymous:false,bannedUntil:null};
 report("identity-contract");const contract=createIdentityContract({mode:"local-test",verifyToken:f.verify,readCurrent:async()=>row,now:()=>f.state.now,
  policy:{maxAgeSeconds:3600,idleSeconds:600,singleSession:true}});
 const token=await sign(ec,claims({user_metadata:{role:"administrator"},app_metadata:{role:"issuer"}}));
 const a=await contract.resolve(token);
 check(a.role==="researcher"&&a.eligibleFor[0]==="reviewer"&&a.authorization==="not_evaluated","authoritative-role");
 row.active=false;await denied(()=>contract.revalidate(token,a));
 return {algorithms:["ES256","RS256"],rotation:true,identity:true};
}
