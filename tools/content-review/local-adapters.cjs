"use strict";
const {createHash}=require("node:crypto");
const {createReviewGate}=require("./gate.cjs");
const SHA=/^[0-9a-f]{40}$/,UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const paths=new Set(["data_news.json","data_events.json"]);
const api="https://api.github.com/repos/guigrigoli-design/lcm-content-sandbox";
// Local-only proof of integration. Hosted projects deliberately not accepted yet.
function createAuthAdapter({createClient,url,publicKey,localFetch}){
 if(url!=="http://127.0.0.1:54321"||typeof createClient!=="function"||typeof localFetch!=="function"||typeof publicKey!=="string")throw Error("Local Auth required");
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey)){
  let claims;try{claims=JSON.parse(Buffer.from(publicKey.split(".")[1],"base64url").toString("utf8"));}catch{throw Error("Public key required");}
  if(claims.role!=="anon")throw Error("Public key required");
 }
 return async token=>{
  if(typeof token!=="string"||token.length>16384||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
  const client=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:localFetch,headers:{Authorization:"Bearer "+token}}});
  const {data:u,error:ue}=await client.auth.getUser(token);
  if(ue||!u?.user)return null;
  const {data:v,error:ve}=await client.auth.getClaims(token),claims=v?.claims;
  if(ve||claims?.sub!==u.user.id||claims.role!=="authenticated"||claims.aal!=="aal2"||typeof claims.session_id!=="string"||!UUID.test(claims.session_id))return null;
  const {data:rows,error}=await client.rpc("lcm_access_context");
  if(error)throw Error("Authorization unavailable");
  const profile=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!profile||profile.user_id!==u.user.id||profile.role!=="administrator"||profile.access_granted!==true||profile.mfa_required!==false)return null;
  const {data:live,error:le}=await client.rpc("lcm_admin_session_valid");
  if(le)throw Error("Session verification unavailable");
  return live===true?{userId:u.user.id,sessionId:claims.session_id,role:"administrator",aal:"aal2",active:true,sessionValid:true}:null;
 };
}
function createGithubReader({request,token}={}){
 if(typeof request!=="function"||(token!==undefined&&(typeof token!=="string"||!token||/[\r\n]/.test(token))))throw Error("Invalid reader configuration");
 request=require("./sandbox-boundary.cjs").restrictTransport(request);
 async function get(path){
  const headers={Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-content-review-readonly"};
  if(token)headers.Authorization="Bearer "+token;
  const r=await request(api+path,{method:"GET",headers,redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error("GitHub read unavailable");
  // Bound the actual streamed response, not only the advertised content length.
  if(!r.body)throw Error("GitHub response missing");
  const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){void reader.cancel().catch(()=>{});throw Error("GitHub response too large");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();return JSON.parse(raw);}finally{reader.releaseLock();}
 }
 async function readHead(){
  const ref=await get("/git/ref/heads/main");
  if(ref.ref!=="refs/heads/main"||ref.object?.type!=="commit"||!SHA.test(ref.object?.sha||""))throw Error("Invalid canonical reference");
  return ref.object.sha;
 }
 async function readFile(path,sha){
  const f=await get("/contents/"+path+"?ref="+sha);
  if(f.type!=="file"||f.path!==path||f.encoding!=="base64"||typeof f.content!=="string"||!SHA.test(f.sha||"")||!Number.isSafeInteger(f.size)||f.size<0||f.size>512*1024)throw Error("Invalid canonical file");
  const bytes=Buffer.from(f.content,"base64");
  if(bytes.length!==f.size||createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==f.sha)throw Error("Canonical blob mismatch");
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 }
 async function readSnapshot(path){
  if(typeof path!=="string"||!paths.has(path))throw Error("Unsupported content path");
  const sha=await readHead(),[rows,assets]=await Promise.all([readFile(path,sha),readFile("scripts/public-assets.json",sha)]);
  if(!Array.isArray(rows)||!Array.isArray(assets)||assets.some(x=>typeof x!=="string")||new Set(assets).size!==assets.length)throw Error("Invalid canonical snapshot");
  return {sha,rows,assets};
 }
 return Object.freeze({readHead,readSnapshot});
}
function createLocalReviewService({auth,github}){
 const verifySession=createAuthAdapter(auth),reader=createGithubReader(github);
 return createReviewGate({verifySession,readSnapshot:reader.readSnapshot,readHead:reader.readHead});
}
module.exports={createAuthAdapter,createGithubReader,createLocalReviewService};
