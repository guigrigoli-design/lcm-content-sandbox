"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const routes=new Map([["/",["text/html; charset=utf-8",path.join(__dirname,"index.html")]],["/catalog.css",["text/css; charset=utf-8",path.join(__dirname,"catalog.css")]],["/model.js",["text/javascript; charset=utf-8",path.join(__dirname,"model.cjs")]],["/fixtures.js",["text/javascript; charset=utf-8",path.join(__dirname,"fixtures.js")]],["/editor.js",["text/javascript; charset=utf-8",path.join(__dirname,"editor.js")]],["/safety.js",["text/javascript; charset=utf-8",path.join(__dirname,"../../js/content-safety.js")]]]);
function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","DENY");res.setHeader("Referrer-Policy","no-referrer");
 res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
 if(!/^127\.0\.0\.1(?::[0-9]+)?$/.test(req.headers.host||"")){res.writeHead(403);return res.end();}
 if(req.method!=="GET"){res.writeHead(405);return res.end();}
 const f=routes.get(req.url);if(!f){res.writeHead(404);return res.end();}
 try{const b=fs.readFileSync(f[1]);res.setHeader("Content-Type",f[0]);res.end(b);}catch{res.writeHead(500);res.end();}
}
if(require.main===module)http.createServer(handler).listen(4187,"127.0.0.1",()=>console.log("LCM sandbox synthetic scientific initiation: http://127.0.0.1:4187/"));
module.exports={handler};