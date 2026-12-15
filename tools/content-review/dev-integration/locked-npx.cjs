#!/usr/bin/env node
"use strict";
// This replacement for npx is copied only to the disposable CI PATH.
const fs=require("node:fs"),path=require("node:path"),{spawnSync}=require("node:child_process");
const fixtures=[
 ["18768",null,"wrangler-worker-pg-smoke.json"],
 ["18769","18869","wrangler-worker-pg-write-a.json"],
 ["18770","18870","wrangler-worker-pg-write-b.json"],
 ["18771","18871","wrangler-private-browser.json"]
];
function allowed(args){
 return fixtures.find(([port,inspector,config])=>JSON.stringify(args)===JSON.stringify(["--yes","wrangler@4.171.1","dev","--local","--ip","127.0.0.1","--port",port,...(inspector?["--inspector-port",inspector]:[]),"--config","tests/integration/"+config]))||null;
}
function main(){
 const args=process.argv.slice(2),match=allowed(args);
 if(!match)throw Error("LOCKED_NPX_BLOCKED:command");
 const temp=path.dirname(__dirname),dir=path.join(temp,"lcm-bundler/node_modules/wrangler"),cli=path.join(dir,"bin/wrangler.js");
 if(path.basename(__dirname)!=="lcm-locked-bin"||fs.realpathSync(cli)!==cli||JSON.parse(fs.readFileSync(path.join(dir,"package.json"))).version!=="4.171.1")throw Error("LOCKED_NPX_BLOCKED:tool");
 const config=path.resolve(args.at(-1));if(fs.realpathSync(config)!==config||!fs.lstatSync(config).isFile())throw Error("LOCKED_NPX_BLOCKED:config");
 fs.appendFileSync(path.join(temp,"lcm-locked-invocations.jsonl"),JSON.stringify({port:match[0],config:match[2],version:"4.171.1"})+"\n",{mode:0o600});
 // Keep the original process group, so the existing test teardown can stop workerd.
 const r=spawnSync(process.execPath,[cli,...args.slice(2)],{stdio:"inherit",env:{...process.env,WRANGLER_SEND_METRICS:"false",CI:"true"}});
 if(r.error)throw r.error;process.exitCode=r.status??1;
}
module.exports={allowed};
if(require.main===module)try{main();}catch(e){console.error(e.message);process.exitCode=1;}
