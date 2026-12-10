"use strict";
// Sandbox-only boundary. No network transport or credential is supplied by this module.
const REPO="guigrigoli-design/lcm-content-sandbox",REPO_ID=1489289295;
const API="https://api.github.com/repos/"+REPO;
const sha="[a-f0-9]{40}",digest="[a-f0-9]{64}";
const getRoutes=[
 new RegExp("^/git/commits/"+sha+"$"),new RegExp("^/git/ref/heads/(main|content-review/"+digest+")$"),
 new RegExp("^/compare/"+sha+"\\.\\.\\."+sha+"$"),
 new RegExp("^/contents/(data_news\\.json|data_events\\.json|scripts/public-assets\\.json)\\?ref="+sha+"$"),
 new RegExp("^/pulls\\?state=all&per_page=100&head=guigrigoli-design%3Acontent-review%2F"+digest+"$")
];
const deny=()=>{throw Error("SANDBOX_TRANSPORT_DENIED");};
function restrictTransport(request,{allowMint=false,allowWrite=false,mintMode="write"}={}){
 if(!["read","write"].includes(mintMode))deny();
 if(typeof request!=="function")throw Error("Explicit sandbox transport required");
 return async (url,opt)=>{
  if(typeof url!=="string"||opt?.redirect!=="error"||!["GET","POST"].includes(opt?.method))deny();
  if(url.startsWith(API+"/")){
   const route=url.slice(API.length);
   if(opt.method==="GET"){if(opt.body!==undefined||!getRoutes.some(r=>r.test(route)))deny();}
   else{
    if(!allowWrite)deny();
    let b;try{b=JSON.parse(opt.body);}catch{deny();}
    if(route==="/git/trees"){
     if(!b||!new RegExp("^"+sha+"$").test(b.base_tree)||!Array.isArray(b.tree)||b.tree.length!==1||!["data_news.json","data_events.json"].includes(b.tree[0].path)||b.tree[0].mode!=="100644"||b.tree[0].type!=="blob"||typeof b.tree[0].content!=="string")deny();
    }else if(route==="/git/commits"){
     if(!b||!new RegExp("^LCM content review "+digest+"$").test(b.message)||!new RegExp("^"+sha+"$").test(b.tree)||!Array.isArray(b.parents)||b.parents.length!==1||!new RegExp("^"+sha+"$").test(b.parents[0]))deny();
    }else if(route==="/git/refs"){
     if(!b||!new RegExp("^refs/heads/content-review/"+digest+"$").test(b.ref)||!new RegExp("^"+sha+"$").test(b.sha))deny();
    }else if(route==="/pulls"){
     if(!b||b.base!=="main"||b.draft!==true||b.maintainer_can_modify!==false||!new RegExp("^content-review/"+digest+"$").test(b.head))deny();
    }else deny();
   }
  }else{
   if(!allowMint||opt.method!=="POST"||!/^https:\/\/api\.github\.com\/app\/installations\/[1-9][0-9]*\/access_tokens$/.test(url))deny();
   let b;try{b=JSON.parse(opt.body);}catch{deny();}
   if(!b||!Array.isArray(b.repository_ids)||b.repository_ids.length!==1||b.repository_ids[0]!==REPO_ID||!b.permissions||Object.keys(b.permissions).length!==3||b.permissions.contents!==mintMode||b.permissions.pull_requests!==mintMode||b.permissions.metadata!=="read")deny();
  }
  return request(url,opt);
 };
}
module.exports={REPO,REPO_ID,restrictTransport};
