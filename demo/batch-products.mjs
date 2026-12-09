import {productVideoSlots,selectedProductContext} from './domain.mjs?v=20261209-duration-1';
export function batchSources(records,previous,fields=[]){return records.flatMap(({row,entry})=>productVideoSlots(row).map(slot=>{
 const id=`P${entry.key}_${row['统计时间']}_V${slot.slot}`;
 const old=previous.find(s=>s.id===id&&s.url===slot.url);
 return old||{...slot,id,rev:1,catalogKey:entry.key,poster:row[`视频封面${slot.slot}`]||'',selectedContext:selectedProductContext(row,fields),includedFields:[...fields],dataKind:entry.kind};
}));}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderProductGroups(state,active){
 const groups=new Map();for(const s of state.sources){const key=s.catalogKey||s.productId||'manual';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);}
 if(!state.batchProducts?.length)return '';
 return `<div class="analysis-product-groups">${[...groups.values()].map(sources=>`<article class="analysis-product-group"><h3>${esc((sources[0]||{}).title||"未命名来源")}</h3><p class="sub">${esc((sources[0]||{}).productId||"manual")} · ${esc((sources[0]||{}).stats?.site)} · ${esc(sources[0].stats?.date)}</p><div class="group-video-grid">${sources.map(s=>`<div>${s.enabled?`<video controls playsinline preload="none" src="${esc(s.url)}" poster="${esc(s.poster)}" aria-label="${esc(s.id)}并列参考视频"></video><button data-action="video" data-id="${esc(s.id)}" class="${s.id===active?'primary':''}">视频${s.slot} · ${state.analyses[s.id]?.segments.length?'已有拆解':'填写拆解'}</button>`:`<div class="missing-video">视频${s.slot} · 未提供</div>`}</div>`).join('')}</div></article>`).join('')}</div>`;
}
