"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const admin=__dirname,tools=path.resolve(__dirname,"..");
const routes=new Map([
 ["/",["text/html; charset=utf-8",path.join(admin,"index.html")]],
 ["/admin.css",["text/css; charset=utf-8",path.join(admin,"admin.css")]],
 ["/admin-editor.js",["text/javascript; charset=utf-8",path.join(admin,"editor.js")]],
 ["/transfer-preview.js",["text/javascript; charset=utf-8",path.join(admin,"transfer-preview.js")]],
 ["/admin-model.js",["text/javascript; charset=utf-8",path.join(admin,"model.cjs")]],
 ["/admin-fixtures.js",["text/javascript; charset=utf-8",path.join(admin,"fixtures.js")]],
 ["/safety.js",["text/javascript; charset=utf-8",path.join(tools,"../js/content-safety.js")]],
 ...[["academic","academic-catalog"],["members","member-catalog"],["structure","research-structure"],
     ["ic","ic-catalog"],["intro","institutional-content"]].flatMap(([alias,folder])=>[
  ["/"+alias+"-model.js",["text/javascript; charset=utf-8",path.join(tools,folder,"model.cjs")]],
  ["/"+alias+"-fixtures.js",["text/javascript; charset=utf-8",path.join(tools,folder,"fixtures.js")]]
 ])
]);
function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
 res.setHeader("X-Frame-Options","DENY");res.setHeader("Referrer-Policy","no-referrer");
 res.setHeader("Cross-Origin-Resource-Policy","same-origin");
 res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
 if(!/^127\.0\.0\.1(?::[0-9]+)?$/.test(req.headers.host||"")){res.writeHead(403);return res.end();}
 if(req.method!=="GET"){res.writeHead(405);return res.end();}
 const match=routes.get(req.url);if(!match){res.writeHead(404);return res.end();}
 try{res.setHeader("Content-Type",match[0]);return res.end(fs.readFileSync(match[1]));}
 catch{res.writeHead(500);return res.end();}
}
if(require.main===module)http.createServer(handler).listen(4189,"127.0.0.1",()=>console.log("LCM synthetic admin center: http://127.0.0.1:4189/"));
module.exports={handler};
