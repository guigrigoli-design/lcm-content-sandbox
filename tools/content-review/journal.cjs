"use strict";
// Isolated server-only adapter; caller must supply a trusted PostgreSQL query function.
// No connection string, credential issuer, Data API access or retry behavior.
const reserveSql="select lcm_review_journal.reserve($1,$2,$3,$4,$5,$6) as ok";
const recordSql="select lcm_review_journal.record($1,$2,$3,$4,$5,$6) as ok";
function createPostgresJournal({query}){
 if(typeof query!=="function")throw Error("Trusted PostgreSQL query required");
 async function call(sql,values){
  const r=await query(sql,values);
  if(!Array.isArray(r?.rows)||r.rows.length!==1||typeof r.rows[0]?.ok!=="boolean")throw Error("Unconfirmed journal result");
  return r.rows[0].ok;
 }
 return Object.freeze({
  reserve: x=>call(reserveSql,[x.digest,x.actorId,x.sessionId,x.baseSha,x.path,x.branch]),
  record: x=>call(recordSql,[x.digest,x.state,x.treeSha??null,x.commitSha??null,x.ref??null,x.prNumber??null])
 });
}
module.exports={createPostgresJournal};
