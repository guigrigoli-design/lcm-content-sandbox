"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const source=require("node:fs").readFileSync(require("node:path").join(__dirname,"../tools/admin-center/connected-transport.js"),"utf8");
const review=require("../tools/admin-center/review-transport-local.cjs");
function request(script) {
  const context={fetch:url=>url};
  vm.runInNewContext(script,context);
  return context.LCMConnectedTransport.request;
}
const opts={method:"POST",mode:"same-origin",redirect:"error",credentials:"omit"};
test("review-only transport admits exactly six extra routes",()=>{
  const original=request(source),local=request(review(source));
  for(const route of ["review-queue/submit","review-queue/list","review-queue/inspect","review-decisions/status","review-decisions/preview","review-decisions/record"]){
    const url="/api/admin/"+route;
    assert.throws(()=>original(url,opts),/TRANSPORT_DENIED/);
    assert.equal(local(url,opts),url);
    for(const change of [{method:"GET"},{mode:"cors"},{redirect:"follow"},{credentials:"include"}])
      assert.throws(()=>local(url,{...opts,...change}),/TRANSPORT_DENIED/);
  }
  for(const bad of ["review-queue/execute","review-queue/submit/","review-decisions/delete","review-queue/list?x=1","other-route"])
    assert.throws(()=>local("/api/admin/"+bad,opts),/TRANSPORT_DENIED/);
  assert.equal(local("/api/admin/drafts/catalog",opts),"/api/admin/drafts/catalog");
  assert.throws(()=>review(""),/REVIEW_TRANSPORT_ANCHOR/);
});
