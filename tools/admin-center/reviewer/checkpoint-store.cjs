"use strict";
// Local POSIX test adapter. The caller supplies a private directory and a separate 256-bit key.
const fs=require("node:fs"),path=require("node:path");
const {createHash,randomBytes,createCipheriv,createDecipheriv}=require("node:crypto");
const {DatabaseSync}=require("node:sqlite");
function check(ok){if(!ok)throw Error("CHECKPOINT_BLOCKED");}
function openStore(directory,secret){
 check(Buffer.isBuffer(secret)&&secret.length===32&&typeof process.getuid==="function");
 const key=Buffer.from(secret),dir=fs.lstatSync(directory);
 check(dir.isDirectory()&&dir.uid===process.getuid()&&!(dir.mode&0o077)&&fs.realpathSync(directory)===directory);
 const file=path.join(directory,"review.sqlite");
 const fd=fs.openSync(file,fs.constants.O_CREAT|fs.constants.O_RDWR|fs.constants.O_NOFOLLOW,0o600);
 try{
  const stat=fs.fstatSync(fd);
  check(stat.isFile()&&stat.nlink===1&&stat.uid===process.getuid()&&!(stat.mode&0o077));
 }finally{fs.closeSync(fd);}
 const db=new DatabaseSync(file);
 const close=()=>{key.fill(0);db.close();};
 try{
  db.exec(`PRAGMA busy_timeout=2000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;
    CREATE TABLE IF NOT EXISTS refs(scope TEXT PRIMARY KEY, sealed BLOB NOT NULL) STRICT;`);
  const lookup=db.prepare("SELECT sealed FROM refs WHERE scope=?");
  const reserve=db.prepare("INSERT OR IGNORE INTO refs VALUES (?,?)");
  const claim=db.prepare("UPDATE refs SET sealed=? WHERE scope=? AND sealed=?");
  const hash=scope=>createHash("sha256").update("lcm-review-v1/"+scope).digest("hex");
  function seal(id,attempt,sent){
   const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
   cipher.setAAD(Buffer.from(id));
   const data=Buffer.concat([cipher.update(JSON.stringify({attempt,sent})),cipher.final()]);
   return Buffer.concat([iv,cipher.getAuthTag(),data]);
  }
  function decode(id,bytes){
   const c=createDecipheriv("aes-256-gcm",key,bytes.subarray(0,12));
   c.setAAD(Buffer.from(id));c.setAuthTag(bytes.subarray(12,28));
   return JSON.parse(Buffer.concat([c.update(bytes.subarray(28)),c.final()]).toString());
  }
  return Object.freeze({close,
   get(scope){
    const id=hash(scope),row=lookup.get(id);
    if(row)return decode(id,row.sealed);
   },
   reserve(scope,attempt){
    const id=hash(scope);
    return reserve.run(id,seal(id,attempt,false)).changes===1;
   },
   claim(scope,attempt){
    const id=hash(scope),row=lookup.get(id);
    if(!row)return false;
    const ref=decode(id,row.sealed);
    return !ref.sent&&ref.attempt===attempt&&claim.run(seal(id,attempt,true),id,row.sealed).changes===1;
   }
  });
 }catch(e){close();throw e;}
}
module.exports={openStore};
