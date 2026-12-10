"use strict";
// Server-only. Query must use the independent least-privilege reader login.
const SQL="select r.digest,r.base_sha as \"baseSha\",r.file_digests as \"fileDigests\",r.branch,e.seq,e.state,e.tree_sha as \"treeSha\",e.commit_sha as \"commitSha\",e.ref,e.pr_number::text as \"prNumber\" from lcm_ic_admission_execution.reservations r cross join lateral (select seq,state,tree_sha,commit_sha,ref,pr_number from lcm_ic_admission_execution.events where digest=r.digest order by seq desc limit 1) e where r.digest=$1";
function createJournalReader({query}){
 if(typeof query!=="function")throw Error("Trusted reader query required");
 return async digest=>{
  if(typeof digest!=="string"||!/^[a-f0-9]{64}$/.test(digest))throw Error("Invalid digest");
  const r=await query(SQL,[digest]);if(!Array.isArray(r?.rows)||r.rows.length>1)throw Error("Unconfirmed journal read");
  if(r.rows.length===0)return null;
  const x=r.rows[0];if(x.digest!==digest||!Number.isSafeInteger(x.seq)||x.seq<0)throw Error("Unconfirmed journal read");
  let n=null;if(x.prNumber!==null){if(typeof x.prNumber!=="string"||!/^\d+$/.test(x.prNumber)||!Number.isSafeInteger(Number(x.prNumber))||Number(x.prNumber)<1)throw Error("Invalid PR number");n=Number(x.prNumber);}
  return Object.freeze({digest:x.digest,baseSha:x.baseSha,fileDigests:x.fileDigests,branch:x.branch,seq:x.seq,state:x.state,treeSha:x.treeSha,commitSha:x.commitSha,ref:x.ref,prNumber:n});
 };
}
module.exports={createJournalReader};
