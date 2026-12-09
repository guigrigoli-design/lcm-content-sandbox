"use strict";
const {createInstallationIssuer}=require("./github-app.cjs");
const {createGithubWriter,createSubmission}=require("./writer.cjs");
// Composition for an isolated server process. No endpoint, hosted Auth or default network.
function createAppSubmission({app,prepare,verifySession,readHead,journal}){
 const issuer=createInstallationIssuer(app),clock=app.clock||Date.now;
 if(typeof prepare!=="function"||typeof verifySession!=="function"||typeof readHead!=="function"||typeof journal?.reserve!=="function"||typeof journal?.record!=="function")throw Error("Trusted submission dependencies required");
 return async input=>{
  let writer,expiresAt;
  async function getWriter(){
   if(!writer){
    const grant=await issuer.mint();expiresAt=grant.expiresAt;
    writer=createGithubWriter({installationToken:grant.token,request:async(url,opt)=>{
     if(clock()>=expiresAt-60000)throw Error("INSTALLATION_TOKEN_EXPIRING");
     return app.request(url,opt);
    }});
   }
   if(clock()>=expiresAt-60000)throw Error("INSTALLATION_TOKEN_EXPIRING");
   return writer;
  }
  const github=Object.freeze(Object.fromEntries(["baseTree","createTree","createCommit","createRef","createDraftPR"].map(name=>[name,async(...args)=>(await getWriter())[name](...args)])));
  // baseTree is reached only after the gate, approved digest, actor and canonical SHA checks.
  // No automatic renewal or replay after a partial external effect.
  return createSubmission({prepare,verifySession,readHead,journal,github})(input);
 };
}
module.exports={createAppSubmission};
