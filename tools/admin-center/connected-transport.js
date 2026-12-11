"use strict";
// Only loaded by connected.html; the offline editor never initiates network transport itself.
globalThis.LCMConnectedTransport=Object.freeze({request:(url,opt)=>{if(typeof url!=="string"||!/^\/api\/admin\/[a-z/]+$/.test(url)||opt?.method!=="POST"||opt.mode!=="same-origin"||opt.redirect!=="error"||opt.credentials!=="omit")throw Error("TRANSPORT_DENIED");return fetch(url,opt);}});
