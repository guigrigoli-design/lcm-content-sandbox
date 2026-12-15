// Local-only projection of a shared, trusted queue. No HTTP endpoint or database writes.
// The loader must obtain a consistent snapshot from an independently authorized source.
// Its output is NOT a client request; the decision and recovery services remain authoritative.
const check=ok=>{if(!ok)throw Error("QUEUE_BLOCKED");};
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const sha=x=>typeof x==="string"&&/^[0-9a-f]{40}$/.test(x);
const validSession=s=>s&&["author","reviewer"].includes(s.role)&&s.aal==="aal2"&&
 uuid(s.userId)&&uuid(s.sessionId);
const same=(a,b)=>a.userId===b.userId&&a.sessionId===b.sessionId&&a.role===b.role&&a.aal===b.aal;
export function createSharedQueue({mode,verifySession,readHead,loadSnapshot,checkpoints,now=Date.now}){
 check(mode==="local-test"&&[verifySession,readHead,loadSnapshot,now].every(f=>typeof f==="function")&&
  typeof checkpoints?.get==="function");
 async function session(bearer,role){
  check(typeof bearer==="string"&&bearer.length>0);
  const s=await verifySession(bearer);
  check(validSession(s)&&s.role===role);
  // Copy scalar identity, never retain a mutable reference returned by the resolver.
  return {userId:s.userId,sessionId:s.sessionId,role:s.role,aal:s.aal};
 }
 function validate(snapshot,head){
  check(snapshot?.head===head&&Array.isArray(snapshot.rows)&&snapshot.rows.length<=500);
  const ids=new Set(),mandates=new Set();
  return snapshot.rows.map(r=>{
   check(r&&uuid(r.id)&&!ids.has(r.id)&&uuid(r.authorId)&&uuid(r.authorSession)&&
    uuid(r.reviewerId)&&r.authorId!==r.reviewerId&&sha(r.baseSha)&&
    ["news","events"].includes(r.kind)&&Number.isSafeInteger(r.version)&&r.version>0&&
    typeof r.title==="string"&&r.title.length<=260&&typeof r.decided==="boolean");
   ids.add(r.id);
   const m=r.mandate;
   if(m!==null){
    check(m&&uuid(m.id)&&!mandates.has(m.id)&&m.reviewerId===r.reviewerId&&
     uuid(m.reviewerSession)&&m.reviewerSession!==r.authorSession&&
     Number.isSafeInteger(m.grantedAt)&&Number.isSafeInteger(m.expiresAt)&&
     m.expiresAt>m.grantedAt&&typeof m.revoked==="boolean");
    mandates.add(m.id);
   }
   // Snapshot is copied before crossing any asynchronous boundary.
   return {...r,mandate:m===null?null:{...m}};
  });
 }
 async function resolve(bearer,role){
  const actor=await session(bearer,role),head=await readHead();
  check(sha(head));
  const rows=validate(await loadSnapshot(Object.freeze({...actor,head})),head);
  const nextHead=await readHead(),again=await session(bearer,role);
  check(nextHead===head&&same(actor,again));
  const stamp=now();check(Number.isSafeInteger(stamp));
  return {actor,rows,head,stamp};
 }
 function active(r,head,stamp){
  const m=r.mandate;
  return r.baseSha===head&&m!==null&&!m.revoked&&m.grantedAt<=stamp&&stamp<m.expiresAt;
 }
 async function reviewer(bearer){
  const {actor,rows,head,stamp}=await resolve(bearer,"reviewer");
  const items=[];
  for(const r of rows){
   if(r.reviewerId!==actor.userId||r.authorId===actor.userId||!active(r,head,stamp)||
      r.mandate.reviewerSession!==actor.sessionId)continue;
   const key=[actor.userId,actor.sessionId,r.id,r.mandate.id].join("/");
   // A terminal submission is never offered for a new decision. Only its own
   // checkpoint permits the desk to show its existing read-only receipt flow.
   if(r.decided&&!checkpoints.get(key))continue;
   items.push({id:r.id,mandate:r.mandate.id,kind:r.kind,version:r.version,
    title:r.title,expiresAt:r.mandate.expiresAt,revoked:false});
  }
  check(items.length<=100);
  return {...actor,bearer,items};
 }
 async function author(bearer){
  const {actor,rows,head,stamp}=await resolve(bearer,"author");
  const items=rows.filter(r=>r.authorId===actor.userId&&r.authorSession===actor.sessionId)
   .map(r=>({id:r.id,kind:r.kind,version:r.version,title:r.title,
    state:r.decided?"decided":active(r,head,stamp)?"in_review":"submitted"}));
  check(items.length<=100);
  // No reviewer identifiers, mandates, tokens, attempt IDs or receipts.
  return {items};
 }
 return Object.freeze({reviewer,author});
}
