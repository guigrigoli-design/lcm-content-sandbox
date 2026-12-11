"use strict";
// Test-only in-memory Git evidence, deliberately no network or GitHub credentials.
const {createHash}=require("node:crypto");
const REPO="guigrigoli-design/lcm-content-sandbox";
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const blob=content=>createHash("sha1").update("blob "+Buffer.byteLength(content)+"\0").update(content).digest("hex");
function createSimulatedGit({baseSha,loseResponse=()=>false}){
 const trees=new Map(),commits=new Map(),refs=new Map(),prs=new Map();let sequence=0;
 const branch=p=>(p.kind==="ic-admission-candidate-v1"?"ic-admission/":"expanded-review/")+p.digest;
 const key=(kind,digest)=>kind+"/"+digest;
 const writer=Object.freeze({
  baseTree:async()=>"b".repeat(40),
  async createTree(p){const files=p.kind==="ic-admission-candidate-v1"?Object.fromEntries(Object.entries(p.proposedFiles).map(([k,v])=>[k,JSON.stringify(v,null,2)+"\n"])):{[p.path]:p.content};const sha=hash(["tree",files]).slice(0,40);trees.set(sha,files);return sha;},
  async createCommit(p,tree){if(!trees.has(tree))throw Error("UNKNOWN_TREE");const sha=hash(["commit",p.digest,tree]).slice(0,40);commits.set(sha,{sha,tree:{sha:tree},parents:[{sha:baseSha}],message:(p.kind==="ic-admission-candidate-v1"?"LCM IC admission ":"LCM expanded review ")+p.digest});return sha;},
  async createRef(p,commit){const b=branch(p);if(!commits.has(commit)||refs.has(b))throw Error("INVALID_REF");refs.set(b,commit);return "refs/heads/"+b;},
  async createDraftPR(p,commit){const b=branch(p);if(refs.get(b)!==commit||prs.has(b))throw Error("INVALID_PR");const number=++sequence;prs.set(b,[{number,draft:true,state:"open",head:{ref:b,sha:commit,repo:{full_name:REPO}},base:{ref:"main",sha:baseSha,repo:{full_name:REPO}}}]);if(loseResponse(p))throw Error("SIMULATED_RESPONSE_LOST");return number;}
 });
 function inspector(kind){return Object.freeze({
  ref:async d=>refs.get(key(kind,d))??null,head:async()=>baseSha,pulls:async d=>structuredClone(prs.get(key(kind,d))??[]),
  commit:async sha=>structuredClone(commits.get(sha)),
  async compare(base,sha){const c=commits.get(sha);if(!c||base!==baseSha)throw Error("UNKNOWN_COMMIT");return {status:"ahead",ahead_by:1,behind_by:0,total_commits:1,commits:[{sha}],files:Object.entries(trees.get(c.tree.sha)).map(([filename,content])=>({filename,status:"modified",sha:blob(content)}))};},
  async file(path,sha){const c=commits.get(sha),content=c&&trees.get(c.tree.sha)?.[path];if(typeof content!=="string")throw Error("UNKNOWN_FILE");return {content,sha:blob(content)};}
 });}
 return Object.freeze({writer,inspector});
}
module.exports={createSimulatedGit};
