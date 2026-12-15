// Local-only composition. No hosted provider, direct login or remote deployment.
import {createLinkedPrivateBoundary} from "./linked-private-boundary.mjs";
import registryModule from "../authority-registry/readers.cjs";
import linkModule from "./identity-link.cjs";
import authorityModule from "../institutional-identity/authority.cjs";
const {createRegistryReaders}=registryModule,{createIdentityLink}=linkModule,{createAuthorityContract}=authorityModule;
export function createPersistentPrivateBoundary({mode,configuredOrigin,configuredMarker,policyRevision,authorityId,queryLinks,queryGrants,access,identity,readHead,createAdapters,loadAsset,now=Date.now}){
 if(mode!=="local-test"||configuredOrigin!=="http://127.0.0.1:18771"||configuredMarker!=="03g7f5-local-only")throw Error("PERSISTENT_PRIVATE_BLOCKED");
 const readers=createRegistryReaders({mode,authorityId,queryLinks,queryGrants});
 const link=createIdentityLink({mode,policyRevision,readLinks:readers.readLinks,now});
 const authority=createAuthorityContract({mode,authorityId,policyRevision,readAuthorization:readers.readAuthorization,now});
 return createLinkedPrivateBoundary({mode,configuredOrigin,configuredMarker:"03g7f3-local-only",access,identity,link,authority,readHead,createAdapters,loadAsset,now});
}
