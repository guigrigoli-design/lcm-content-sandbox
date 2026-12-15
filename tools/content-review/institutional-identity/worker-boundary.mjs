// Stateless Fetch boundary: experimental read-only subset, no production entry point.
import protocol from "./http-protocol.cjs";
const {project}=protocol;
const LIMIT=8192,OUT=300000,encoder=new TextEncoder();
const headers=Object.freeze({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"});
const response=(status,value,extra={})=>new Response(JSON.stringify(value),{status,headers:{...headers,...extra}});
const deny=status=>response(status,{error:"BLOCKED",mayRetry:false});
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===k;
async function readBounded(request){
 if(!request.body)return null;
 const reader=request.body.getReader(),parts=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>LIMIT){await reader.cancel();return null;}parts.push(value);
  }
  const bytes=new Uint8Array(size);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;}
  return bytes;
 }finally{reader.releaseLock();}
}
export function createWorkerBoundary({mode,origin,dispatch}){
 if(mode!=="local-test"||!/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(origin)||typeof dispatch!=="function")throw Error("WORKER_BOUNDARY_BLOCKED");
 return async request=>{
  try{
   const url=new URL(request.url),h=request.headers;
   if(url.origin!==origin||h.get("host")!==url.host||h.has("cookie"))return deny(403);
   if(url.pathname!=="/console"||url.search)return deny(404);
   if(request.method!=="POST")return response(405,{error:"BLOCKED",mayRetry:false},{Allow:"POST"});
   const auth=h.get("authorization");
   if(h.get("origin")!==origin||(h.has("sec-fetch-site")&&h.get("sec-fetch-site")!=="same-origin")||
    !auth||!/^Bearer [A-Za-z0-9._~-]{1,16384}$/.test(auth))return deny(403);
   if(h.get("content-type")!=="application/json"||h.has("content-encoding"))return deny(415);
   const len=h.get("content-length");
   if(len!==null&&(!/^\d+$/.test(len)||Number(len)>LIMIT))return deny(413);
   const bytes=await readBounded(request);if(!bytes)return deny(413);
   let cmd;try{cmd=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return deny(400);}
   if(!cmd||typeof cmd!=="object"||Array.isArray(cmd))return deny(400);
   // No volatile session, checkpoint or mutation semantics on an isolate.
   if(["save","write","logout"].includes(cmd.action))return deny(403);
   if(cmd.action==="list"){
    if(!exact(cmd,"action,page")||!["mine","home","received","history","checking"].includes(cmd.page))return deny(400);
   }else if(cmd.action==="read"){
    if(!exact(cmd,"action,attempt,id,mandate,page")||!["received","history","checking"].includes(cmd.page)||
     !uuid(cmd.id)||!uuid(cmd.mandate)||!uuid(cmd.attempt)||cmd.attempt[14]!=="4"||!"89ab".includes(cmd.attempt[19]))return deny(400);
   }else return deny(403); // open creates volatile state in the current review desk
   // Dispatch must revalidate live authorization and scope; this boundary is not an identity provider.
   const result=await dispatch({bearer:auth.slice(7),command:cmd});
   const encoded=JSON.stringify(result);if(typeof encoded!=="string"||encoder.encode(encoded).length>OUT)return deny(409);
   project(cmd,JSON.parse(encoded));
   return new Response(encoded,{status:200,headers});
  }catch{return deny(409);}
 };
}
