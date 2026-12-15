"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const p=require("../../../docs/03g8o6-visual-stability.json"),prior=require("../../../docs/03g8o5-responsive-license.json"),{verifyResponsivePlan}=require("./responsive-license-plan.cjs");
const root=fs.realpathSync(path.resolve(__dirname,"../../..")),sha=b=>createHash("sha256").update(b).digest("hex"),check=(v,w)=>{if(!v)throw Error("VISUAL_STABILITY_BLOCKED:"+w);};
function read(f){const a=path.join(root,f);check(fs.realpathSync(a)===a&&fs.lstatSync(a).isFile(),"file");return fs.readFileSync(a);}
function verifyPlan({mode,configuredMarker}={}){
 check(mode==="local-test"&&configuredMarker===p.stage&&p.decision==="NO_GO"&&p.deployment==="blocked"&&!p.hostedVerified&&p.result===null&&p.notices.experimentalOnly&&!p.notices.published&&!p.notices.mediaRedistributionApproved,"scope");
 verifyResponsivePlan({mode:"local-test",configuredMarker:prior.stage});
 for(const [f,h] of Object.entries(p.pins)){const b=read(f);check(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===h,"pin");}
 check(p.capture.attempts===4&&p.capture.consecutiveEqual===2&&p.capture.pixelTolerance===0&&p.capture.mask==="iframe-only","criteria");
 return {stage:p.stage,hostedVerified:false,decision:"NO_GO"};
}
function noticeProjection(){
 const map=new Map(prior.licenses.map((x,i)=>[p.notices.paths[i],read(x.localPath)]));
 const notice=["LCM — avisos de terceiros (projeção experimental, não publicar)","Alpine.js 3.13.3 — MIT — ver ALPINE-MIT.md","Tailwind CSS 3.4.17 — MIT — ver TAILWIND-MIT.txt","Font Awesome Free 6.4.2 — MIT (código), OFL 1.1 (fontes), CC BY 4.0 (formatos de ícones aplicáveis) — ver FONT-AWESOME.txt","Bandeiras: Flagpedia / Flagcdn — procedência registrada, uso institucional pendente.","Fotografia: Unsplash — página original e direitos de terceiros não verificados. Redistribuição bloqueada.","SVG de contingência: gerado no projeto.","Este aviso não constitui parecer jurídico nem autorização de publicação.",""].join("\n");
 map.set(p.notices.paths[3],Buffer.from(notice));
 return {files:map.size,hashes:Object.fromEntries([...map].map(([k,b])=>[k,sha(b)])),includedIn95Assets:false,published:false,redistributionApproved:false};
}
async function stabilize(page,options){
 // Observe the same complete rendered state on both sides; only test-time loading policy changes.
 const imageState=await page.evaluate(async()=>{
  const imgs=[...document.images];for(const i of imgs)i.loading="eager";
  const settle=async i=>{try{await i.decode();}catch{await new Promise(resolve=>requestAnimationFrame(resolve));try{await i.decode();}catch{}}};
  await Promise.all(imgs.map(settle));await document.fonts.ready;
  window.scrollTo(0,0);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return {images:imgs.length,decoded:imgs.filter(i=>i.complete&&i.naturalWidth>0).length,scrollX:window.scrollX,scrollY:window.scrollY};
 });
 check(imageState.images===imageState.decoded&&imageState.scrollX===0&&imageState.scrollY===0,"image-or-scroll");
 let prev=null;
 for(let i=1;i<=p.capture.attempts;i++){
  const h=sha(await page.screenshot(options));
  if(h===prev)return {hash:h,attempts:i,images:imageState.images};
  prev=h;
 }
 throw Error("VISUAL_STABILITY_BLOCKED:unstable-capture");
}
module.exports={verifyPlan,noticeProjection,stabilize};
