"use strict";
// Local rehearsal only. No network, secret signing key or authorization decision.
// A trusted key provider supplies a fresh project-bound public JWKS snapshot.
const issuer="https://lcm-synthetic.invalid/auth/v1";
const algorithms=Object.freeze({
 ES256:Object.freeze({kty:"EC",import:{name:"ECDSA",namedCurve:"P-256"},verify:{name:"ECDSA",hash:"SHA-256"}}),
 RS256:Object.freeze({kty:"RSA",import:{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},verify:{name:"RSASSA-PKCS1-v1_5"}})
});
const check=x=>{if(!x)throw Error("JWT_UNAVAILABLE");};
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const kid=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const second=x=>Number.isSafeInteger(x)&&x>=0&&x<=Math.floor(Number.MAX_SAFE_INTEGER/1000);
function bytes(s){
 check(typeof s==="string"&&s.length>0&&/^[A-Za-z0-9_-]+$/.test(s)&&s.length%4!==1);
 const b=atob(s.replace(/-/g,"+").replace(/_/g,"/"));
 check(btoa(b).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")===s);
 return Uint8Array.from(b,c=>c.charCodeAt(0));
}
// JSON.parse validates the grammar; a separate scan rejects duplicate decoded
// member names, including escaped spellings, in every object. Depth is bounded.
function json(s){
 const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes(s));
 const result=JSON.parse(text);check(object(result));
 const stack=[],tokens=/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g;
 let token;
 while((token=tokens.exec(text))){
  const v=token[0];
  if(v==="{"||v==="["){stack.push(v==="{"?new Set():null);check(stack.length<=32);}
  else if(v==="}"||v==="]")stack.pop();
  else if(/^\s*:/.test(text.slice(tokens.lastIndex))){
   const set=stack.at(-1),name=JSON.parse(v);check(set instanceof Set&&!set.has(name));set.add(name);
  }
 }
 return result;
}
function publicKey(j,alg){
 check(object(j)&&kid(j.kid)&&j.alg===alg&&j.kty===algorithms[alg].kty&&
  (j.use===undefined||j.use==="sig")&&
  (j.key_ops===undefined||Array.isArray(j.key_ops)&&j.key_ops.length===1&&j.key_ops[0]==="verify")&&
  (j.ext===undefined||j.ext===true));
 const allowed=alg==="ES256"?["kty","kid","alg","use","key_ops","ext","crv","x","y"]:["kty","kid","alg","use","key_ops","ext","n","e"];
 check(Object.keys(j).every(k=>allowed.includes(k)));
 if(alg==="ES256"){
  check(j.crv==="P-256"&&bytes(j.x).length===32&&bytes(j.y).length===32);
  return {key:{kty:"EC",crv:"P-256",x:j.x,y:j.y},size:64};
 }
 const n=bytes(j.n);check([256,384,512].includes(n.length)&&n[0]>=128&&j.e==="AQAB");
 return {key:{kty:"RSA",n:j.n,e:j.e},size:n.length};
}
function createJwtVerifier({mode,expectedIssuer,allowedAlgorithms,loadKeys,now=Date.now,maxLifetimeSeconds=900}){
 check(mode==="local-test"&&expectedIssuer===issuer&&typeof loadKeys==="function"&&typeof now==="function"&&
  Array.isArray(allowedAlgorithms)&&allowedAlgorithms.length>0&&allowedAlgorithms.length<=2&&
  new Set(allowedAlgorithms).size===allowedAlgorithms.length&&allowedAlgorithms.every(a=>Object.hasOwn(algorithms,a))&&
  Number.isSafeInteger(maxLifetimeSeconds)&&maxLifetimeSeconds>=60&&maxLifetimeSeconds<=3600);
 const allowed=new Set(allowedAlgorithms);
 function time(c){
  const ms=now();check(Number.isSafeInteger(ms)&&ms>=0);const t=Math.floor(ms/1000);
  check(second(c.iat)&&second(c.exp)&&c.iat<=t&&c.exp>t&&c.exp>c.iat&&c.exp-c.iat<=maxLifetimeSeconds&&
   (c.nbf===undefined||second(c.nbf)&&c.nbf<=t&&c.nbf<c.exp));
 }
 return async token=>{
  try{
   check(typeof token==="string"&&token.length<=16384);
   const parts=token.split(".");check(parts.length===3&&parts[0].length<=1024&&parts[1].length<=14336&&parts[2].length<=1024);
   const h=json(parts[0]),c=json(parts[1]),sig=bytes(parts[2]);
   check(Object.keys(h).every(k=>["alg","kid","typ"].includes(k))&&allowed.has(h.alg)&&kid(h.kid)&&
    (h.typ===undefined||h.typ==="JWT"));
   check(c.iss===issuer&&c.aud==="authenticated"&&c.role==="authenticated"&&c.aal==="aal2"&&c.is_anonymous===false&&
    uuid(c.sub)&&uuid(c.session_id));
   time(c);
   // Never use jku/x5u, token issuer or kid to construct a network destination.
   const snapshot=structuredClone(await loadKeys(Object.freeze({issuer})));
   check(object(snapshot)&&Object.keys(snapshot).sort().join(",")==="issuer,keys"&&snapshot.issuer===issuer&&
    Array.isArray(snapshot.keys)&&snapshot.keys.length>=1&&snapshot.keys.length<=16&&
    snapshot.keys.every(j=>object(j)&&kid(j.kid))&&new Set(snapshot.keys.map(j=>j.kid)).size===snapshot.keys.length);
   const j=snapshot.keys.find(j=>j.kid===h.kid);
   const p=publicKey(j,h.alg);check(sig.length===p.size);
   const alg=algorithms[h.alg],key=await crypto.subtle.importKey("jwk",p.key,alg.import,false,["verify"]);
   check(await crypto.subtle.verify(alg.verify,key,sig,new TextEncoder().encode(parts[0]+"."+parts[1])));
   time(c); // expiration may occur during key lookup/verification
   // Never expose token, key, app_metadata, user_metadata or claimed human role.
   return Object.freeze({userId:c.sub,sessionId:c.session_id,aal:"aal2",expiresAt:c.exp*1000});
  }catch{throw Error("JWT_UNAVAILABLE");}
 };
}
module.exports={createJwtVerifier};
