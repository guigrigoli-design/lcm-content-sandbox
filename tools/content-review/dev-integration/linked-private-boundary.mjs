// Separate request-local composition of the private read-only boundary.
// The editorial service receives a bound identity and cannot select another bearer.
import {createPrivateRehearsalBoundary} from "./private-boundary.mjs";
import linkModule from "./identity-link.cjs";
import authorityModule from "../institutional-identity/authority.cjs";
const {bindIdentity}=linkModule,{createAuthorizedReviewService}=authorityModule;
export function createLinkedPrivateBoundary({mode,configuredOrigin,configuredMarker,access,identity,link,authority,readHead,createAdapters,loadAsset,now=Date.now}){
 if(mode!=="local-test"||configuredOrigin!=="http://127.0.0.1:18771"||configuredMarker!=="03g7f3-local-only"||
  typeof access?.verifyToken!=="function"||typeof identity?.resolve!=="function"||typeof link?.evaluate!=="function"||
  typeof authority?.evaluate!=="function"||![readHead,createAdapters,loadAsset,now].every(f=>typeof f==="function"))throw Error("LINKED_PRIVATE_BLOCKED");
 return async request=>{
  let bound,accessEvidence;
  const accessToken=request.headers.get("cf-access-jwt-assertion");
  const admission=async()=>{
   try{
    const a=await access.verifyToken(accessToken);
    const e=JSON.stringify([a.accessSubject,a.expiresAt]);
    if(accessEvidence!==undefined&&accessEvidence!==e)return false;
    accessEvidence=e;return true;
   }catch{return false;}
  };
  const boundary=createPrivateRehearsalBoundary({mode,configuredOrigin,configuredMarker:"03g7f1-local-only",loadAsset,
   verifyAdmission:async()=>{
    if(!await admission())return false;
    // After dispatch, revalidate both the link and live institutional identity.
    if(bound){try{await bound.resolve(request.headers.get("authorization").slice(7));}catch{return false;}}
    return true;
   },
   dispatch:async({bearer,command})=>{
    bound=bindIdentity({mode,identity,verifyAccess:access.verifyToken,link,accessToken,bearer});
    const service=createAuthorizedReviewService({mode,identity:bound,authority,readHead,createAdapters,now});
    return service.dispatch({bearer,command});
   }});
  return boundary(request);
 };
}
