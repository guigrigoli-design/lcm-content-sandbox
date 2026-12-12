"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createLocalPools}=require("../tools/content-review/local-pools.cjs");
const profiles=["authorizer","writer","reader","decider"];
function setup(overrides={},fault={}){
 const created=[],calls=[],releases=[],ended=[];
 class Pool{
  constructor(config){this.config=config;created.push(config);}
  on(event,fn){assert.equal(event,"error");assert.equal(typeof fn,"function");}
  async connect(){
   if(fault.connect)throw Error("private detail");
   const login=this.config.user,db=this.config.database;let role;
   return {query:async(sql,params)=>{calls.push({login,sql,params});
    if(sql.startsWith("SET LOCAL ROLE "))role=sql.slice(15);
    if(sql.startsWith("select session_user"))return {rows:[{login,role:fault.role??role,db:fault.db??db}]};
    if(sql===fault.sql)throw Error("private connection detail");
    return {rows:[{ok:true}]};
   },release:discard=>releases.push(discard)};
  }
  async end(){ended.push(this.config.user);}
 }
 const config={Pool,host:"127.0.0.1",port:5432,database:"lcm_local_test",credentials:Object.fromEntries(profiles.map(k=>[k,{user:"lcm_login_"+k,password:"synthetic-password-"+k}])),limits:{max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:10000,statementTimeoutMs:3000,lockTimeoutMs:1000,queryTimeoutMs:5000}};
 return {create:()=>createLocalPools({...config,...overrides}),config,created,calls,releases,ended};
}
test("four independent local pools, bounded config and explicit roles",async()=>{
 const s=setup(),p=s.create();assert.equal(s.created.length,4);assert.equal(new Set(s.created.map(x=>x.user)).size,4);
 assert.ok(s.created.every(x=>x.max===2&&x.statement_timeout===3000&&x.lock_timeout===1000&&x.query_timeout===5000));
 for(const k of ["authorizationQuery","writerQuery","readerQuery","deciderQuery"])assert.deepEqual(await p[k]("select synthetic($1)",["value"]),{rows:[{ok:true}]});
 assert.equal(s.calls.filter(x=>x.sql==="COMMIT").length,4);assert.deepEqual(s.releases,[false,false,false,false]);
 await Promise.all([p.close(),p.close()]);assert.equal(s.ended.length,4);await assert.rejects(p.readerQuery("select synthetic($1)",["x"]),/UNCONFIRMED/);
});
test("reject hosted targets, generic database and shared passwords before pool construction",()=>{
 for(const o of [{host:"db.example.invalid"},{database:"postgres"},{limits:{}}]){const s=setup(o);assert.throws(s.create);assert.equal(s.created.length,0);}
 const s=setup();s.config.credentials.writer.password=s.config.credentials.reader.password;assert.throws(s.create);assert.equal(s.created.length,0);
});
test("role or database mismatch blocks actual query and discards connection",async()=>{
 for(const fault of [{role:"postgres"},{db:"postgres"}]){const s=setup({},fault),p=s.create();await assert.rejects(p.writerQuery("select synthetic($1)",["x"]),/UNCONFIRMED/);assert.ok(!s.calls.some(x=>x.sql==="select synthetic($1)"));assert.deepEqual(s.releases,[true]);await p.close();}
});
test("failures sanitized without retry including uncertain commit",async()=>{
 for(const fault of [{connect:true},{sql:"select synthetic($1)"},{sql:"COMMIT"}]){const s=setup({},fault),p=s.create();await assert.rejects(p.writerQuery("select synthetic($1)",["x"]),{message:"DATABASE_OPERATION_UNCONFIRMED"});assert.ok(s.calls.filter(x=>x.sql==="select synthetic($1)").length<=1);assert.deepEqual(s.releases,fault.connect?[]:[true]);await p.close();}
});
test("reject non SELECT or multiple statements before checkout",async()=>{const s=setup(),p=s.create();await assert.rejects(p.readerQuery("delete from t",[]),/UNCONFIRMED/);await assert.rejects(p.readerQuery("select 1; select 2",[]),/UNCONFIRMED/);assert.equal(s.calls.length,0);await p.close();});
