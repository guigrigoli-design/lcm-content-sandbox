// Ephemeral synthetic Access keys; shares signing utilities, not trust policy.
import access from "../../tools/content-review/dev-integration/access-verifier.cjs";
import {key,sign,id,stamp,b64,claims as supabaseClaims,fixture as supabaseFixture} from "./jwt-vectors.mjs";
import {createPrivateRehearsalBoundary} from "../../tools/content-review/dev-integration/private-boundary.mjs";
export {key,sign,id,stamp,b64,supabaseClaims};
export const issuer="https://lcm-access-synthetic.invalid",audience="a".repeat(64),origin="http://127.0.0.1:18771";
export const claims=(extra={})=>({iss:issuer,aud:[audience],type:"app",sub:id(30),email:"synthetic@example.invalid",iat:stamp/1000-10,exp:stamp/1000+300,...extra});
export function fixture(keys){
 const state={keys:keys.map(x=>x.jwk),issuer,now:stamp,reads:0};
 const config={mode:"local-test",expectedIssuer:issuer,expectedAudience:audience,now:()=>state.now,loadKeys:async s=>{
  if(s.issuer!==issuer)throw Error("wrong issuer");state.reads++;return {issuer:state.issuer,keys:state.keys};
 }};
 return {state,config,...access.createAccessVerifier(config)};
}
export const request=(path,token,opts={})=>new Request(origin+path,{...opts,headers:{Host:new URL(origin).host,...(token?{"Cf-Access-Jwt-Assertion":token}:{}),...opts.headers}});
const check=(x,label)=>{if(!x)throw Error("ACCESS_VECTOR_FAILED:"+label);};
export async function exerciseAccessRuntime(){
 const k=await key("RS256","access-a"),next=await key("RS256","access-b"),f=fixture([k,next]),good=await sign(k,claims());
 const supabaseKey=await key("ES256","supabase-independent"),supabase=supabaseFixture([supabaseKey]);
 const bearer=await sign(supabaseKey,supabaseClaims());
 let reads=0,dispatches=0;
 const boundary=createPrivateRehearsalBoundary({mode:"local-test",configuredOrigin:origin,configuredMarker:"03g7f1-local-only",
  verifyAdmission:f.verifyAdmission,loadAsset:async()=>{reads++;return "PRIVATE FIXTURE";},
  dispatch:async({bearer})=>{await supabase.verify(bearer);dispatches++;return {items:[],now:stamp};}});
 for(const bad of [null,"forged",await sign(k,claims({aud:["b".repeat(64)]})),await sign(k,supabaseClaims())]){
  check((await boundary(request("/",bad))).status===403,"denial");
 }
 check(reads===0,"no asset read");
 const accepted=await boundary(request("/",good));check(accepted.status===200&&await accepted.text()==="PRIVATE FIXTURE","asset");
 const api=(token,bearer)=>boundary(request("/console",token,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",...(bearer?{Authorization:"Bearer "+bearer}:{})},body:JSON.stringify({action:"list",page:"received"})}));
 check((await api(good,null)).status===403&&dispatches===0,"separate bearer");
 check((await api(good,good)).status===409&&dispatches===0,"access is not supabase");
 check((await api(bearer,bearer)).status===403&&dispatches===0,"supabase is not access");
 check((await api(good,bearer)).status===200&&dispatches===1,"both cryptographic gates");
 f.state.keys=[next.jwk];check((await boundary(request("/",good))).status===403,"removed key");
 check((await boundary(request("/",await sign(next,claims())))).status===200,"rotated key");
 return {algorithm:"RS256",privateBoundary:true,rotation:true,separateBearer:true};
}
