// Synthetic local workerd test only. Never deploy this fixture Worker.
import accessModule from "../../tools/content-review/dev-access-http.cjs";
import snapshotModule from "../../tools/content-review/dev-prepared-snapshot.cjs";
import fixture from "../../tools/admin-center/fixtures.js";
const origin="https://lcm-eceme-dev.guigrigoli.workers.dev",authOrigin="https://myfgimscxvczmkhxunij.supabase.co",teamOrigin="https://synthetic.cloudflareaccess.com",user="11111111-1111-4111-8111-111111111111",allowedEmail="fixture@example.invalid";
const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
const snapshot=snapshotModule.seal({data:fixture.data,assets});
export default {async fetch(req){
 if(req.method==="GET")return new Response("READY");
 try{
  const {jwk,assertion,bearer,denyAt}=await req.json(),calls=[],diagnostics=[];
  const request=async(url,opt)=>{
   // Validate the actual workerd Request constructor, not Node's implementation.
   const native=new Request(url,opt);
   if(native.redirect!=="manual"||opt.cache!=="no-store")throw Error("TRANSPORT_MODE");
   calls.push(url);
   if(denyAt===url)return new Response(null,{status:302,headers:{Location:"https://example.invalid/never-follow"}});
   if(url===teamOrigin+"/cdn-cgi/access/certs")return new Response(JSON.stringify({keys:[jwk]}));
   if(url===authOrigin+"/auth/v1/user")return new Response(JSON.stringify({id:user,is_anonymous:false}));
   if(url===authOrigin+"/rest/v1/rpc/lcm_admin_session_valid")return new Response("true");
   throw Error("UNEXPECTED_EXTERNAL_URL");
  };
  const now=()=>1000;
  const handle=accessModule.createDevAccessHttp({admin:{mode:"development",origin,authOrigin,publishableKey:"sb_publishable_synthetic",request,now,snapshotRaw:Buffer.from(JSON.stringify(snapshot)),expectedDigest:snapshot.snapshotDigest},access:{teamOrigin,audience:"a".repeat(64),allowedEmail,request,now}},c=>diagnostics.push(c));
  const r=await handle(new Request(origin+"/api/admin/snapshot",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+bearer,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":assertion,Cookie:"CF_Authorization=synthetic"},body:"{}"}));
  const body=await r.json();
  return Response.json({status:r.status,diagnostics,calls,snapshotOk:body.data?.snapshotDigest===snapshot.snapshotDigest});
 }catch{return Response.json({error:"SMOKE_UNCONFIRMED"},{status:500});}
}};
