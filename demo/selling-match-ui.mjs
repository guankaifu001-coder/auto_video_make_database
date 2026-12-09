import {connectSelling,reviewConnection,sellingConnections,connectionIssues,matchReferences} from './selling-match.mjs?v=20261209-matching-1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSellingReview(state){
 const links=sellingConnections(state),pending=matchReferences(state).find(a=>a.id===state.pendingSellingRef);
 return `<section class="selling-review"><h3>B 卖点 · 人工审阅与连线</h3><p>① 绿卡选择参考表达 → ② 蓝卡连接我方卖点 → ③ 审阅这条匹配 → ④ 保存并整合。只借鉴表达，不把竞品参数当作我方事实。</p>${pending?`<p class="selling-pending">正在连接：${esc(pending.id)} ${esc(pending.title)}。请点蓝色卡片上的“连接到此卖点”。<button data-selling-action="cancel">取消连线</button></p>`:''}${links.map(link=>{
 const ref=state.library.find(a=>a.id===link.referenceId),issues=connectionIssues(link,state.product,state.library),ok=!issues.length;
 return `<article class="selling-review-pair" data-selling-pair="${esc(link.id)}"><div><span class="selling-reference-label">爆款表达 · ${esc(link.referenceId)}</span><p>${esc(ref?.sellingPoint||ref?.title||'参考已失效')}</p></div><b>→</b><div><span class="selling-own-label">我方产品 · ${esc(link.factId)}</span><p>${esc(link.factText)}</p></div><div class="selling-pair-review"><strong>${ok?'✓ 匹配已人工审阅':'待处理：'+esc(issues.join('；'))}</strong><label>匹配理由 / 修改要求（选填）<textarea rows="2" data-selling-note="${esc(link.id)}" placeholder="例如只借用开合展示方式，我方容量和机构按我方资料。">${esc(link.reviewNote||'')}</textarea></label><div class="actions"><button data-selling-action="review" data-id="${esc(link.id)}">${link.reviewed?'撤销审阅':'我已核对，这条匹配合理'}</button><button data-selling-action="refresh" data-id="${esc(link.id)}">按当前资料重新连接</button><button data-selling-action="remove" data-id="${esc(link.id)}">删除连接</button></div></div></article>`;
 }).join('')||'<p class="sub">暂无连接。绿色是参考表达，蓝色是当前商品资料，不自动凑配。</p>'}</section>`;
}
export function installSellingMatching(h){
 const invalidate=()=>{const s=h.getState();for(const r of s.recipes||[])if(r.sellingConnections?.length)r.mixContinuity=false;h.persist();};
 document.addEventListener('click',e=>{const output=e.target.closest('[data-selling-output]'),input=e.target.closest('[data-selling-input]'),action=e.target.closest('[data-selling-action]');if(!output&&!input&&!action)return;
 e.preventDefault();e.stopPropagation();const s=h.getState();try{
 if(output){s.pendingSellingRef=output.dataset.sellingOutput;h.persist();h.render();return;}
 if(input){if(!s.pendingSellingRef)throw Error('先在绿色参考卡点“从此表达连线”');const link=connectSelling(s,s.pendingSellingRef,input.dataset.sellingInput);s.selection.selling||=[];if(!s.selection.selling.includes(link.referenceId))s.selection.selling.push(link.referenceId);s.pendingSellingRef=null;invalidate();h.render();h.toast('连接已建立，请在上方逐对审阅');return;}
 const id=action.dataset.id,kind=action.dataset.sellingAction,link=sellingConnections(s).find(x=>x.id===id);
 if(kind==='cancel')s.pendingSellingRef=null;
 if(kind==='review')reviewConnection(s,id,!link?.reviewed);
 if(kind==='refresh'){if(!link)throw Error('连接不存在');connectSelling(s,link.referenceId,link.factId);}
 if(kind==='remove')s.sellingConnections=s.sellingConnections.filter(x=>x.id!==id);
 invalidate();h.render();
 }catch(err){if(input){const details=input.closest('.cb-card')?.querySelector('details');if(details)details.open=true;}h.toast(err.message);}
 });
 document.addEventListener('change',e=>{const s=h.getState(),el=e.target;if(el.matches('[data-product-fact-check]')){const fact=s.product.facts.find(f=>f.id===el.dataset.productFactCheck);if(fact){fact.verified=el.checked;s.product.rev++;invalidate();h.render();h.toast('产品依据已更新，已有连接需要重新核对');}}});
 document.addEventListener('input',e=>{if(!e.target.matches('[data-selling-note]'))return;const s=h.getState(),link=sellingConnections(s).find(x=>x.id===e.target.dataset.sellingNote);if(link){link.reviewNote=e.target.value;link.reviewed=false;invalidate();const row=e.target.closest('[data-selling-pair]');if(row)row.querySelector('strong').textContent='匹配说明已修改，请重新审阅';}});
}
