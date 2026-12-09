"use strict";
// Loaded only during synthetic tests. The tested components use injected mocks.
const deny=()=>{throw Error("NETWORK_DISABLED_IN_SYNTHETIC_TEST");};
globalThis.fetch=deny;
for(const mod of ["node:http","node:https"]){const m=require(mod);m.request=deny;m.get=deny;}
const net=require("node:net");net.connect=deny;net.createConnection=deny;net.Socket.prototype.connect=deny;
