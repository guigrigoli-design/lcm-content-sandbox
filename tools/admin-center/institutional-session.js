/* Bridge to the existing institutional Supabase client/controller. No second client or credential storage. */
(function(factory){if(typeof module!=="undefined"&&module.exports)module.exports=factory();else globalThis.LCMInstitutionalSession=factory();})(function(){
 "use strict";
 const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i,JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
 const fail=()=>{throw Error("AUTH_REQUIRED");};
 function createSessionBridge({client,controller,onInvalidate=()=>{},now=Date.now}){
  if(!client?.auth||typeof client.auth.getSession!=="function"||typeof client.auth.getUser!=="function"||typeof client.auth.mfa?.getAuthenticatorAssuranceLevel!=="function"||typeof client.auth.onAuthStateChange!=="function"||typeof client.rpc!=="function"||!controller||typeof onInvalidate!=="function"||typeof now!=="function")throw Error("Existing institutional auth dependencies required");
  let epoch=0,closed=false,bound=null;
  const admin=()=>{const s=controller.state;return s?.phase==="authorized"&&s.profile?.role==="administrator"&&typeof s.profile.id==="string"&&UUID.test(s.profile.id)?s.profile.id:null;};
  const invalidate=()=>{epoch++;bound=null;onInvalidate();};
  // Do not call asynchronous Supabase methods from the auth event callback.
  const subscription=client.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="PASSWORD_RECOVERY"||(bound&&session?.user?.id!==bound))invalidate();
   else if(event==="TOKEN_REFRESHED"||event==="SIGNED_IN"||event==="MFA_CHALLENGE_VERIFIED"){epoch++;} // Reject any in-flight validation; next operation rechecks.
  })?.data?.subscription;
  if(typeof subscription?.unsubscribe!=="function")throw Error("Auth subscription unavailable");
  async function getToken(){
   const id=admin(),version=epoch;
   if(closed||!id)fail();
   try{
    const u=await client.auth.getUser();if(u.error||u.data?.user?.id!==id||u.data.user.is_anonymous!==false)fail();
    const a=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(a.error||a.data?.currentLevel!=="aal2")fail();
    const live=await client.rpc("lcm_admin_session_valid");if(live.error||live.data!==true)fail();
    const s=await client.auth.getSession(),session=s.data?.session,t=session?.access_token;
    if(s.error||session?.user?.id!==id||typeof t!=="string"||t.length>16384||!JWT.test(t)||!Number.isFinite(session.expires_at)||session.expires_at*1000<=now()+30000||closed||version!==epoch||admin()!==id)fail();
    bound=id;return t;
   }catch{invalidate();fail();}
  }
  function synchronize(){if(bound&&admin()!==bound)invalidate();}
  function close(){if(closed)return;closed=true;subscription.unsubscribe();invalidate();}
  return Object.freeze({getToken,synchronize,invalidate,close});
 }
 return Object.freeze({createSessionBridge});
});
