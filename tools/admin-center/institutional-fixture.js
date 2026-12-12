/* Test-only auth adapter: actual institutional controller, simulated SDK. */
(function(){
 "use strict";
 const id="11111111-1111-4111-8111-111111111111",listeners=new Set(),$=id=>document.getElementById(id);
 let role=null,aal="aal1",signed=false,mounted=null;
 const ok=data=>({data,error:null}),user=()=>({id,is_anonymous:false}),session=()=>signed?{user:user(),access_token:"synthetic.fixture.token",expires_at:Math.floor(Date.now()/1000)+3600}:null;
 const client={auth:{
  async signInWithPassword({email}){role=email==="admin@example.invalid"?"administrator":"researcher";aal="aal1";signed=true;return ok({session:session()});},
  async getUser(){return ok({user:signed?user():null});},
  async getSession(){return ok({session:session()});},
  async signOut(){signed=false;for(const f of listeners)f("SIGNED_OUT",null);return ok({});},
  onAuthStateChange(fn){listeners.add(fn);return {data:{subscription:{unsubscribe(){listeners.delete(fn);}}}};},
  mfa:{async getAuthenticatorAssuranceLevel(){return ok({currentLevel:aal,nextLevel:role==="administrator"?"aal2":aal});},async listFactors(){return ok({totp:[{id:"fixture-factor",status:"verified"}]});},async challengeAndVerify(){aal="aal2";return ok({});}}
 },async rpc(name){if(name==="lcm_admin_session_valid")return ok(signed&&role==="administrator"&&aal==="aal2");if(name==="lcm_access_context")return ok(signed?[{user_id:id,display_name:"Synthetic",role,access_granted:role!=="administrator"||aal==="aal2",mfa_required:role==="administrator"&&aal!=="aal2"}]:[]);throw Error("Unexpected RPC");}};
 const controller=createLcmAuthController(client,s=>{$("fixture-auth-status").textContent=s.phase+(s.profile?" "+s.profile.role:"");$("fixture-mfa").hidden=s.phase!=="challenge";mounted?.synchronize();});
 mounted=LCMInstitutionalAdmin.mount({client,controller,localProposalMode:location.port==="4191"});
 client.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")controller.signedOut();});
 $("fixture-admin").onclick=()=>controller.login("admin@example.invalid","synthetic");
 $("fixture-researcher").onclick=()=>controller.login("researcher@example.invalid","synthetic");
 $("fixture-mfa").onclick=()=>controller.verify("123456");
 $("fixture-logout").onclick=()=>controller.logout();
})();
