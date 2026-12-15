// Candidate connector for a local Hyperdrive binding. Never accept a client-supplied DSN.
// Reuses the pool-shaped interfaces of the existing transaction adapters, but
// creates and closes a new Client for each transaction; no global socket or retry.
const roles=Object.freeze({queue:"lcm_queue_login",receipt:"lcm_receipt_login",assessment:"lcm_assessment_login"});
const fail=()=>Error("WORKER_PG_UNAVAILABLE");
export function createWorkerPgAdapters({mode,bindings,Client}){
 if(mode!=="local-test"||typeof Client!=="function"||!bindings)throw fail();
 const specs=Object.entries(roles).map(([name,role])=>{
  try{
   const b=bindings[name],value=b?.connectionString;
   if(typeof value!=="string"||value.length>1024)throw fail();
   const u=new URL(value);
   // workerd registers a synthetic DNS/socket alias for each local Hyperdrive binding.
   // The runner still pins the origin DSN to loopback. SQL adapters independently
   // check current_database/session_user/current_user and the origin server port.
   const direct=u.hostname==="127.0.0.1"&&u.search==="";
   const synthetic=/^[a-f0-9]{32}\.hyperdrive\.local$/.test(u.hostname)&&u.search==="?sslmode=disable"&&
    b.host===u.hostname&&b.port===5432&&b.user===role&&b.database==="lcm_local_increment"&&
    b.password===decodeURIComponent(u.password);
   if(!["postgres:","postgresql:"].includes(u.protocol)||(!direct&&!synthetic)||u.port!=="5432"||
    u.pathname!=="/lcm_local_increment"||u.username!==role||!u.password||u.hash)throw fail();
   return [name,value];
  }catch{throw fail();}
 });
 return Object.freeze(Object.fromEntries(specs.map(([name,connectionString])=>[name,Object.freeze({
  async connect(){
   let client;
   try{
    client=new Client({connectionString,connectionTimeoutMillis:3000,query_timeout:6000});
    // Avoid process-level errors on asynchronous socket loss.
    client.on("error",()=>{});
    await client.connect();
   }catch{if(client)try{await client.end();}catch{}throw fail();}
   let closed=false,closing;
   return Object.freeze({
    async query(sql,args){if(closed)throw fail();try{return await client.query(sql,args);}catch{throw fail();}},
    release(){if(!closed){closed=true;closing=Promise.resolve().then(()=>client.end()).catch(()=>{});}return closing;}
   });
  }
 })])));
}
