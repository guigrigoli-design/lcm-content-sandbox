"use strict";
// Used only behind the disposable PostgreSQL review UI gate.
module.exports=function reviewTransport(source) {
  const anchor=String.raw`!/^\/api\/admin\/[a-z/]+$/.test(url)`;
  if(source.split(anchor).length!==2) throw Error("REVIEW_TRANSPORT_ANCHOR");
  const paths=["review-queue/submit","review-queue/list","review-queue/inspect",
    "review-decisions/status","review-decisions/preview","review-decisions/record"]
    .map(route=>"/api/admin/"+route);
  return source.replace(anchor,()=>"("+anchor+"&&!"+JSON.stringify(paths)+".includes(url))");
};
