"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {isTailwindReference}=require("../tools/content-review/dev-integration/local-public-assets-v3.cjs");
test("03G.8O.3 canonical root CDN URL matches the controlled CSS reference only",()=>{
 for(const url of ["https://cdn.tailwindcss.com","https://cdn.tailwindcss.com/"])assert.equal(isTailwindReference(url),true);
 for(const url of ["https://cdn.tailwindcss.com/other","https://cdn.tailwindcss.com/?x=1","https://cdn.tailwindcss.com/#x","https://cdn.tailwindcss.com.example.invalid/","http://cdn.tailwindcss.com/","https://user@cdn.tailwindcss.com/","invalid"])assert.equal(isTailwindReference(url),false);
});
