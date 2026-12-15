"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const {randomBytes}=require("node:crypto");
const {createExecutorConsole}=require("./executor-console-local.cjs");
// Loopback only. The short-lived secret is returned to the local test harness, never logged.
async function serveLocal(dispatch,prefix,profiles) {
  const key=randomBytes(32).toString("hex"),expires=Date.now()+300000;
  const sessions=new Map(),keys={};
  if(profiles){
    for(const [role,handler] of Object.entries(profiles)){
      const secret=randomBytes(32).toString("hex");
      keys[role]=secret;sessions.set("Bearer "+secret,handler);
    }
  }else sessions.set("Bearer "+key,dispatch);
  let origin,closed=false;
  const assets=new Map([["/",["html","text/html"]],["/executor.css",["css","text/css"]],
    ["/executor.js",["js","application/javascript"]]]);
  const review=prefix==="reviewer/index";
  if(prefix==="central-local"){
    assets.set("/review.css",["reviewer/review.css","text/css"]);
    assets.set("/app.mjs",["reviewer/app.mjs","application/javascript"]);
    assets.set("/panel.mjs",["../content-review/review-recovery/panel.mjs","application/javascript"]);
  }
  if(prefix==="supervision/index"){
    assets.clear();
    for(const [url,file,type] of [["/","supervision/index.html","text/html"],["/supervision.css","supervision/style.css","text/css"],["/supervision.js","supervision/app.js","application/javascript"]])assets.set(url,[file,type]);
  }
  if(review){
    assets.clear();
    for(const [url,file,type] of [["/","reviewer/index.html","text/html"],["/review.css","reviewer/review.css","text/css"],
      ["/start.mjs","reviewer/start.mjs"],["/app.mjs","reviewer/app.mjs"],["/panel.mjs","../content-review/review-recovery/panel.mjs"]])
      assets.set(url,[file,type||"application/javascript"]);
  }
  const server=http.createServer(async(req,res)=>{
    const send=(code,value)=>{res.writeHead(code,{"Content-Type":"application/json"});res.end(JSON.stringify(value));};
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    try {
      if(!origin || req.headers.host!==origin.slice(7))return send(403,{});
      if(req.method==="GET" && assets.has(req.url)){
        const [ext,type]=assets.get(req.url);
        const bytes=fs.readFileSync(path.join(__dirname,review||ext.includes("/")?ext:(ext==="css"?"executor-local":prefix)+"."+ext));
        res.writeHead(200,{"Content-Type":type+"; charset=utf-8"});return res.end(bytes);
      }
      if(req.method!=="POST" || req.url!=="/console")return send(404,{});
      if(closed || Date.now()>=expires || req.headers.origin!==origin || req.headers.cookie ||
        !sessions.has(req.headers.authorization) || req.headers["content-type"]!=="application/json")return send(403,{});
      const parts=[];let size=0;
      for await(const part of req){size+=part.length;if(size>(profiles?300000:1024))return send(413,{});parts.push(part);}
      const cmd=JSON.parse(Buffer.concat(parts).toString());
      if(closed || Date.now()>=expires)return send(403,{});
      const handler=sessions.get(req.headers.authorization);
      if(!handler)return send(403,{});
      const result=await handler(cmd);
      if(result.closed)sessions.delete(req.headers.authorization);
      send(200,{...result,expiresIn:Math.max(0,expires-Date.now())});
    } catch {send(409,{blocked:true});}
  });
  server.requestTimeout=10000;
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  origin="http://127.0.0.1:"+server.address().port;
  return {origin,...(profiles?{keys}:{key}),close:()=>new Promise(resolve=>{closed=true;server.close(resolve);})};
}
const serveExecutor=config=>serveLocal(createExecutorConsole(config),"executor-local");
const serveReconciliation=config=>serveLocal(require("./reconciliation-console-local.cjs").createConsole(config),"reconciliation-local");
const serveGovernance=config=>serveLocal(require("./governance-console-local.cjs").createConsole(config),"governance-local");
const serveCentral=profiles=>serveLocal(null,"central-local",profiles);
const serveReview=handler=>serveLocal(null,"reviewer/index",{reviewer:handler});
const serveSupervision=handler=>serveLocal(null,"supervision/index",{issuer:handler});
module.exports={serveSupervision,serveReview,serveExecutor,serveReconciliation,serveGovernance,serveCentral};
