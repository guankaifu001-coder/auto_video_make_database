import {copyText} from './clipboard.mjs?v=20261209-operator-1';
import {activateMatch,inspectMatch,matchPrompt,importMatchAnalysis,exportMatchVersion} from './match-advisor.mjs?v=20261210-user-flow-1';
import {connectCanvasPorts} from './canvas-ports.mjs?v=20261209-match-1';
import {connectSelling,reviewConnection,sellingConnections,connectionIssues,matchReferences} from './selling-match.mjs?v=20261210-user-flow-1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSellingReview(state){
 const links=sellingConnections(state),pending=matchReferences(state).find(a=>a.id===state.pendingSellingRef);
 return `<section class="selling-review"><h3>B 卖点 · 人工审阅与连线</h3><p>① 绿卡选择参考表达 → ② 蓝卡连接我方卖点 → ③ 选择采用版本 → ④ 辅助分析或人工填写 → ⑤ 人工确认 → 整合生成脚本。同一参考可连接并采用多个我方卖点，也可将不合适的匹配移出本条。只借鉴表达，不把竞品参数当作我方事实。</p>${pending?`<p class="selling-pending">正在连接：${esc(pending.id)} ${esc(pending.title)}。请点蓝色卡片上的“连接到此卖点”。<button data-selling-action="cancel">取消连线</button></p>`:''}${links.map(link=>{
 const ref=state.library.find(a=>a.id===link.referenceId),issues=connectionIssues(link,state.product,state.library),ok=!issues.length;
 return `<article class="selling-review-pair" data-selling-pair="${esc(link.id)}"><div><span class="selling-reference-label">爆款表达 · ${esc(link.referenceId)}</span><p>${esc(ref?.sellingPoint||ref?.title||'参考已失效')}</p></div><b>→</b><div><span class="selling-own-label">我方产品 · ${esc(link.factId)}</span><p>${esc(link.factText)}</p></div><div class="selling-pair-review"><b>${esc(link.referenceId)} → ${esc(link.factId)} · ${link.adopted===false?'候选版本':'当前采用版本'}</b><strong>${ok?'✓ 匹配已人工审阅':'待处理：'+esc(issues.join('；'))}</strong>${link.analysis?`<div class="match-analysis"><b>${link.analysis.provider==='local-rules'?'本地规则检查（非AI评分）':'模型匹配建议'} · ${esc(link.analysis.decision)}${link.analysis.score==null?'':' · '+link.analysis.score+'分'}</b><p>借用：${esc(link.analysis.borrow)}</p><p>修改：${esc(link.analysis.changes)}</p><p>我方画面：${esc(link.analysis.visual)}</p><p>风险：${esc((link.analysis.risks||[]).join('；')||'未列出，仍需人工核对')}</p></div>`:''}<div class="actions"><button data-selling-action="${link.adopted===false?'adopt':'exclude'}" data-id="${esc(link.id)}">${link.adopted===false?'采用此卖点':'✓ 已采用 · 移出本条'}</button><button data-selling-action="inspect" data-id="${esc(link.id)}">运行匹配检查</button><button data-selling-action="copy-agent" data-id="${esc(link.id)}">复制AI匹配指令</button><button data-selling-action="export-version" data-id="${esc(link.id)}">导出匹配版本</button></div><details><summary>回填AI匹配建议（免费手动）</summary><textarea data-match-return="${esc(link.id)}" rows="4" placeholder="粘贴此版本的JSON返回"></textarea><button data-selling-action="import-analysis" data-id="${esc(link.id)}">读取建议，等待人工确认</button></details><label>人工判断 / 修改要求<textarea rows="2" data-selling-note="${esc(link.id)}" placeholder="例如只借用开合展示方式，我方容量和机构按我方资料。">${esc(link.reviewNote||'')}</textarea></label><div class="actions"><button data-selling-action="review" data-id="${esc(link.id)}">${link.reviewed?'撤销审阅':'我已核对，这条匹配合理'}</button><button data-selling-action="refresh" data-id="${esc(link.id)}">按当前资料重新连接</button><button data-selling-action="remove" data-id="${esc(link.id)}">删除连接</button></div></div></article>`;
 }).join('')||'<p class="sub">暂无连接。绿色是参考表达，蓝色是当前商品资料，不自动凑配。</p>'}</section>`;
}
export function installSellingMatching(h){
 const invalidate=()=>{const s=h.getState();for(const r of s.recipes||[])if(r.sellingConnections?.length)r.mixContinuity=false;h.persist();};
 document.addEventListener('click',async e=>{const output=e.target.closest('[data-selling-output]'),input=e.target.closest('[data-selling-input]'),action=e.target.closest('[data-selling-action]');if(!output&&!input&&!action)return;
 e.preventDefault();e.stopPropagation();const s=h.getState();try{
 if(output){s.pendingSellingRef=output.dataset.sellingOutput;h.persist();h.render();return;}
 if(input){if(!s.pendingSellingRef)throw Error('先在绿色参考卡点“从此表达连线”');connectCanvasPorts(s,{nodeId:s.pendingSellingRef,side:'right'},{nodeId:'FACT-'+input.dataset.sellingInput,side:'left'});s.pendingSellingRef=null;invalidate();h.render();h.toast('连接已建立，请在上方逐对审阅');return;}
 const id=action.dataset.id,kind=action.dataset.sellingAction,link=sellingConnections(s).find(x=>x.id===id);
 if(kind==='adopt')activateMatch(s,id);if(kind==='exclude'&&link)link.adopted=false;
 if(kind==='inspect')inspectMatch(s,id);
 if(kind==='copy-agent'){await copyText(matchPrompt(s,id));h.toast('已复制：在即梦独立对话分析，再将JSON回填此版本');return;}
 if(kind==='import-analysis'){const raw=[...document.querySelectorAll('[data-match-return]')].find(x=>x.dataset.matchReturn===id)?.value;importMatchAnalysis(s,id,raw);}
 if(kind==='export-version'){const url=URL.createObjectURL(new Blob([JSON.stringify(exportMatchVersion(s,id),null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=link.referenceId+'-'+link.factId+'-匹配版本.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
 if(kind==='cancel')s.pendingSellingRef=null;
 if(kind==='review')reviewConnection(s,id,!link?.reviewed);
 if(kind==='refresh'){if(!link)throw Error('连接不存在');connectSelling(s,link.referenceId,link.factId);}
 if(kind==='remove'){s.sellingConnections=s.sellingConnections.filter(x=>x.id!==id);s.canvasConnections=(s.canvasConnections||[]).filter(x=>x.matchId!==id);}
 invalidate();h.render();
 }catch(err){if(input){const details=input.closest('.cb-card')?.querySelector('details');if(details)details.open=true;}h.toast(err.message);}
 });
 document.addEventListener('change',e=>{const s=h.getState(),el=e.target;if(el.matches('[data-product-fact-check]')){const fact=s.product.facts.find(f=>f.id===el.dataset.productFactCheck);if(fact){fact.verified=el.checked;s.product.rev++;invalidate();h.render();h.toast('产品依据已更新，已有连接需要重新核对');}}});
 document.addEventListener('input',e=>{if(!e.target.matches('[data-selling-note]'))return;const s=h.getState(),link=sellingConnections(s).find(x=>x.id===e.target.dataset.sellingNote);if(link){link.reviewNote=e.target.value;link.reviewed=false;invalidate();const row=e.target.closest('[data-selling-pair]');if(row)row.querySelector('strong').textContent='匹配说明已修改，请重新审阅';}});
}
