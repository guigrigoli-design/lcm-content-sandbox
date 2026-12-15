// Separate test entrypoint: two independent local processes.
// Scenario IDs are fixed synthetic UUIDs, not an arbitrary fault command.
import {createFixture} from "./worker-pg-smoke.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scripted=Object.freeze({
 [id(8001)]:Object.freeze({function:"reserve_distributed"}),
 [id(8002)]:Object.freeze({function:"claim_distributed"}),
 [id(8003)]:Object.freeze({function:"record_distributed"}),
 [id(8004)]:Object.freeze({function:"record_distributed",rollback:true})
});
const instances=Object.freeze({
 A:createFixture({origin:"http://127.0.0.1:18769",marker:"03g6z-local-only",write:true}),
 B:createFixture({origin:"http://127.0.0.1:18770",marker:"03g6z-local-only",write:true,faults:scripted})
});
export default {fetch(request,env){
 if(env.LCM_REHEARSAL!=="03g6z-local-only"||!Object.hasOwn(instances,env.LCM_INSTANCE))return new Response("BLOCKED",{status:403});
 return instances[env.LCM_INSTANCE].fetch(request,env);
}};
