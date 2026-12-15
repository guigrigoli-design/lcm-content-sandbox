"use strict";
// Independent Access application assertion verifier. Synthetic issuer/audience only.
// No remote JWKS fetch, no identity-provider role mapping, no acceptance of service tokens.
const issuer="https://lcm-access-synthetic.invalid",audience="a".repeat(64);
const check=x=>{if(!x)throw Error("ACCESS_UNAVAILABLE");};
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

function keyMaterial(j){
 check(object(j)&&kid(j.kid)&&j.alg==="RS256"&&j.kty==="RSA"&&j.use==="sig"&&
  (j.key_ops===undefined||Array.isArray(j.key_ops)&&j.key_ops.length===1&&j.key_ops[0]==="verify")&&
  (j.ext===undefined||j.ext===true)&&Object.keys(j).every(k=>["kty","kid","alg","use","key_ops","ext","n","e"].includes(k)));
 const n=bytes(j.n);check([256,384,512].includes(n.length)&&n[0]>=128&&j.e==="AQAB");
 return {key:{kty:"RSA",n:j.n,e:j.e},size:n.length};
}
function createAccessVerifier({mode,expectedIssuer,expectedAudience,loadKeys,now=Date.now,maxLifetimeSeconds=3600}){
 check(mode==="local-test"&&expectedIssuer===issuer&&expectedAudience===audience&&typeof loadKeys==="function"&&typeof now==="function"&&
  Number.isSafeInteger(maxLifetimeSeconds)&&maxLifetimeSeconds>=60&&maxLifetimeSeconds<=86400);
 function time(c){
  const ms=now();check(Number.isSafeInteger(ms)&&ms>=0);const t=Math.floor(ms/1000);
  check(second(c.iat)&&second(c.exp)&&c.iat<=t&&c.exp>t&&c.exp>c.iat&&c.exp-c.iat<=maxLifetimeSeconds&&
   (c.nbf===undefined||second(c.nbf)&&c.nbf<=t&&c.nbf<c.exp));
 }
 async function verifyToken(token){
  try{
   check(typeof token==="string"&&token.length<=16384);
   const p=token.split(".");check(p.length===3&&p[0].length<=1024&&p[1].length<=14336&&p[2].length<=1024);
   const h=json(p[0]),c=json(p[1]),sig=bytes(p[2]);
   check(Object.keys(h).every(k=>["alg","kid","typ"].includes(k))&&h.alg==="RS256"&&kid(h.kid)&&(h.typ===undefined||h.typ==="JWT"));
   // Candidate deliberately admits a human application token for one audience only.
   check(c.iss===issuer&&Array.isArray(c.aud)&&c.aud.length===1&&c.aud[0]===audience&&c.type==="app"&&uuid(c.sub)&&
    typeof c.email==="string"&&c.email.length<=254&&/^[^\s@]+@[^\s@]+$/.test(c.email)&&
    !Object.hasOwn(c,"common_name")&&!Object.hasOwn(c,"service_token_id")&&
    (c.service_token_status===undefined||c.service_token_status===false));
   time(c);
   const snapshot=structuredClone(await loadKeys(Object.freeze({issuer})));
   check(object(snapshot)&&Object.keys(snapshot).sort().join(",")==="issuer,keys"&&snapshot.issuer===issuer&&
    Array.isArray(snapshot.keys)&&snapshot.keys.length>=1&&snapshot.keys.length<=16&&
    snapshot.keys.every(j=>object(j)&&kid(j.kid))&&new Set(snapshot.keys.map(j=>j.kid)).size===snapshot.keys.length);
   const j=snapshot.keys.find(j=>j.kid===h.kid),k=keyMaterial(j);
   check(sig.length===k.size);
   const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},key=await crypto.subtle.importKey("jwk",k.key,alg,false,["verify"]);
   check(await crypto.subtle.verify({name:alg.name},key,sig,new TextEncoder().encode(p[0]+"."+p[1])));
   time(c);
   // No email, token, session grant or Supabase role is returned.
   return Object.freeze({accessSubject:c.sub,expiresAt:c.exp*1000});
  }catch{throw Error("ACCESS_UNAVAILABLE");}
 }
 async function verifyAdmission(request){
  try{await verifyToken(request.headers.get("cf-access-jwt-assertion"));return true;}catch{return false;}
 }
 return Object.freeze({verifyToken,verifyAdmission});
}
module.exports={createAccessVerifier};
