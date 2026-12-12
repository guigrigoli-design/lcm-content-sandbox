/* Candidate renderer; not installed in public path. */
function renderPublications(app) {
 const {lang,data,menuLabels}=app,docs=data.publications||[],esc=LCMContent.escape;
 const labels=({pt:["Todos os domínios","Filtrar por domínio","Nenhuma publicação neste domínio."],en:["All domains","Filter by domain","No publications in this domain."],es:["Todos los dominios","Filtrar por dominio","No hay publicaciones en este dominio."]})[lang]||["Todos os domínios","Filtrar por domínio","Nenhuma publicação neste domínio."];
 const ids=[1,2,3],title=id=>LCMContent.DOMAIN_TITLES[id][lang]||LCMContent.DOMAIN_TITLES[id].pt;
 const filter=ids=> "publicationDomain === 0"+ids.map(id=>" || publicationDomain === "+id).join("");
 const years=[...new Set(docs.map(d=>d.year))].sort((a,b)=>b-a);
 return `<div class="container mx-auto px-6 py-12" x-data="{publicationDomain:0}"><h2 class="text-2xl font-bold text-[#1e3a2c] uppercase text-center mb-12">${esc(menuLabels[lang].publications)}</h2><div class="max-w-5xl mx-auto"><label class="block mb-6 font-bold">${esc(labels[1])}<select x-model.number="publicationDomain" class="block mt-2 w-full border rounded p-2"><option value="0">${esc(labels[0])}</option>${ids.map(id=>`<option value="${id}">${esc(title(id))}</option>`).join("")}</select></label>${ids.filter(id=>!docs.some(d=>d.domain_id===id)).map(id=>`<p x-show="publicationDomain === ${id}" role="status">${esc(labels[2])}</p>`).join("")}${years.map(y=>{
 const rows=docs.filter(d=>d.year===y);
 return `<div class="mb-12" x-show="${filter([...new Set(rows.map(d=>d.domain_id).filter(id=>ids.includes(id)))])}"><div class="flex items-center mb-6"><span class="bg-black text-white px-4 py-1 rounded font-bold text-xs">${esc(y)}</span><div class="h-px bg-gray-200 flex-grow ml-4"></div></div><div class="space-y-4">${rows.map(d=>{
 const valid=ids.includes(d.domain_id),link=LCMContent.link(d.link);
 return `<div x-show="${filter(valid?[d.domain_id]:[])}" class="bg-white border-l-4 border-[#1e3a2c] p-4 sm:p-6 shadow-sm flex justify-between items-center gap-2 group"><div class="min-w-0 break-words"><h4 class="font-bold text-sm text-[#1e3a2c] leading-snug uppercase">${esc(d.title)}</h4><p class="text-[10px] text-gray-500 font-bold mt-2 italic">${esc(d.authors||"")}</p>${valid?`<p class="text-xs mt-2">${esc(title(d.domain_id))}</p>`:""}</div><a ${link?`href="${esc(link)}"`:"aria-disabled=\"true\""} aria-label="${esc(d.title)}" target="_blank" rel="noopener noreferrer" class="text-[#1e3a2c] text-3xl ml-2 sm:ml-6 shrink-0 hover:scale-110 transition"><i class="fa-solid fa-file-pdf"></i></a></div>`;
 }).join("")}</div></div>`;
 }).join("")}</div></div>`;
}
if(typeof module!=="undefined"&&module.exports)module.exports={renderPublications};