"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
global.LCMContent=require("../js/content-safety.js");
const {renderPublications}=require("../tools/migration/public-renderers/view_publications.js");
const docs=[{title:"First",authors:"Author",year:2026,domain_id:1,link:"https://example.invalid/a"},{title:"Second",year:2025,domain_id:2,link:"https://example.invalid/b"},{title:"Legacy",year:2025,subarea_id:4,link:"javascript:alert(1)"}];
const app=lang=>({lang,data:{publications:docs},menuLabels:{[lang]:{publications:"Articles"}}});
test("chronological default retains all records and safe links",()=>{const h=renderPublications(app("pt"));assert.ok(h.indexOf("2026")<h.indexOf("2025"));for(const d of docs)assert.ok(h.includes(d.title));assert.doesNotMatch(h,/href="javascript:/);assert.match(h,/publicationDomain:0/);});
test("explicit domains only; legacy records remain in all",()=>{const h=renderPublications(app("pt"));assert.match(h,/publicationDomain === 0 \|\| publicationDomain === 1/);assert.match(h,/publicationDomain === 0 \|\| publicationDomain === 2/);assert.match(h,/x-show="publicationDomain === 0"[^>]*><div[^>]*><h4[^>]*>Legacy/);assert.match(h,/Nenhuma publicação neste domínio/);});
test("three languages and escaping",()=>{for(const l of ["pt","en","es"]){const a=app(l);a.data={publications:[{...docs[0],title:"<script>alert(1)</script>"}]};const h=renderPublications(a);assert.ok(h.includes(LCMContent.DOMAIN_TITLES[1][l]));assert.doesNotMatch(h,/<script>/);}});
