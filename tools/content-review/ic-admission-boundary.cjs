"use strict";
// Sandbox-only boundary. No network transport or credential is supplied by this module.
const REPO="guigrigoli-design/lcm-content-sandbox",REPO_ID=1489289295;
const API="https://api.github.com/repos/"+REPO;
const sha="[a-f0-9]{40}",digest="[a-f0-9]{64}";
const getRoutes=[
 new RegExp("^/git/commits/"+sha+"$"),new RegExp("^/git/ref/heads/(main|ic-admission/"+digest+")$"),
 new RegExp("^/compare/"+sha+"\\.\\.\\."+sha+"$"),
 new RegExp("^/contents/(data_intro\\.json|data_news\\.json|data_events\\.json|data_domains\\.json|data_researchers\\.json|data_coordinators\\.json|data_emeriti\\.json|data_publications\\.json|data_theses\\.json|data_ic\\.json)\\?ref="+sha+"$"),
 new RegExp("^/pulls\\?state=all&per_page=100&head=guigrigoli-design%3Aic-admission%2F"+digest+"$")
];
const deny=()=>{throw Error("SANDBOX_TRANSPORT_DENIED");};
function restrictTransport(request,{allowWrite=false}={}){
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
     if(!b||!new RegExp("^"+sha+"$").test(b.base_tree)||!Array.isArray(b.tree)||b.tree.length!==2||!b.tree.every((x,i)=>x&&x.path===["data_ic.json","data_researchers.json"][i]&&x.mode==="100644"&&x.type==="blob"&&typeof x.content==="string"&&Buffer.byteLength(x.content)<=262144))deny();
    }else if(route==="/git/commits"){
     if(!b||!new RegExp("^LCM IC admission "+digest+"$").test(b.message)||!new RegExp("^"+sha+"$").test(b.tree)||!Array.isArray(b.parents)||b.parents.length!==1||!new RegExp("^"+sha+"$").test(b.parents[0]))deny();
    }else if(route==="/git/refs"){
     if(!b||!new RegExp("^refs/heads/ic-admission/"+digest+"$").test(b.ref)||!new RegExp("^"+sha+"$").test(b.sha))deny();
    }else if(route==="/pulls"){
     if(!b||b.base!=="main"||b.draft!==true||b.maintainer_can_modify!==false||!new RegExp("^ic-admission/"+digest+"$").test(b.head))deny();
    }else deny();
   }
  }else deny();
  return request(url,opt);
 };
}
module.exports={REPO,REPO_ID,restrictTransport};
