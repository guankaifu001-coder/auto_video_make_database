import {renderAssetSummary} from './asset-details.mjs?v=20261209-compact-1';
import {assetDuration,roundSeconds} from './duration.mjs?v=20261209-duration-1';
import {productSellingCards,sellingConnections,connectionIssues,matchProductKey} from './selling-match.mjs?v=20261209-matching-1';
import {renderSellingReview} from './selling-match-ui.mjs?v=20261209-compact-1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const POS_KEY='meiying_board_pos_v4_compact';
const COLS={H:{x:8,label:'A · 钩子'},V:{x:272,label:'B · 爆款卖点解析 · 绿色'},P:{x:536,label:'B · 我方产品卖点 · 蓝色'},C:{x:800,label:'C · 收尾'}};
const COMBO_X=1064;
function loadPos(){try{return JSON.parse(localStorage.getItem(POS_KEY)||'{}')||{}}catch{return {}}}
function savePos(p){try{localStorage.setItem(POS_KEY,JSON.stringify(p))}catch{}}
export function renderComposerBoard(c,lib){
 const s=c.state,sel=s.selection||{},key=matchProductKey(s.product),links=sellingConnections(s);
 const assets=(lib||[]).filter(a=>a&&['H','S','C'].includes(a.kind)&&a.confirmed&&a.origin!=='demo'&&!a.superseded&&(a.kind!=='S'||a.origin!=='own'||(a.createdForProduct&&matchProductKey(a.createdForProduct)===key)||a.adaptationProductKey===key));
 const groups={H:assets.filter(a=>a.kind==='H'),V:assets.filter(a=>a.kind==='S'&&a.origin!=='own'),P:[...productSellingCards(s.product),...assets.filter(a=>a.kind==='S'&&a.origin==='own')],C:assets.filter(a=>a.kind==='C')};
 const pos=loadPos(),selected=a=>a.kind==='H'?sel.hook===a.id:a.kind==='C'?sel.cta===a.id:(sel.selling||[]).includes(a.id);
 const cols=Object.entries(COLS).map(([group,col])=>{
  const cards=groups[group].map((a,i)=>{
   const fact=a.id.startsWith('FACT-'),on=!fact&&selected(a),p=pos[a.id]||[col.x,56+i*300];
   const title=fact?a.text:a.title;
   const controls=group==='V'?`<button type="button" data-selling-output="${esc(a.id)}">${s.pendingSellingRef===a.id?'选择蓝卡连接':'● 从此连线'}</button>`:fact?`<button type="button" data-selling-input="${esc(a.factId)}" title="${a.verified?'连接这条我方卖点':'先在详情中核实资料'}">● 连接此卖点</button>`:'';
   const body=fact?`<div class="cb-scene"><b>画面展示</b><p>${esc(a.visual||'待补充画面描述（当前仅有产品资料）')}</p></div><details class="asset-full-details"><summary>详情</summary><label class="check"><input type="checkbox" data-product-fact-check="${esc(a.factId)}" ${a.verified?'checked':''}>已有产品资料依据</label><p class="own-fact-full">${esc(a.text)}</p><p>${esc(a.source)}</p><p>${esc(s.product.asin||'')} · ${esc(s.product.market||'')}</p></details>`:renderAssetSummary(a,s);
   return `<article class="cb-card ${group==='V'?'is-reference-b':group==='P'?'is-own-b':''} ${on?'on':''}" data-cb-id="${esc(a.id)}" data-cb-kind="${a.kind}" data-cb-group="${group}" style="left:${p[0]}px;top:${p[1]}px"><header class="cb-drag-handle"><b>${esc(fact?a.factId:a.id)}</b><span title="${esc(title)}">${esc(title)}</span></header>${body}<div class="cb-card-actions">${controls}${fact?'':`<button type="button" data-cb-select aria-pressed="${on?'true':'false'}">${on?'✓ 已选':'选入组合'}</button>`}</div></article>`;
  }).join('');
  return `<div class="cb-col"><div class="cb-col-title" style="left:${col.x}px">${col.label}</div>${cards||`<p class="cb-empty" style="left:${col.x}px">${group==='P'?'先在01选择我方商品，读取产品卖点。':'暂无已校对的同类素材。'}</p>`}</div>`;
 }).join('');
 const hidden=assets.map(a=>`<input type="${a.kind==='S'?'checkbox':'radio'}" name="cb-${a.kind}" data-selection="${a.kind}" value="${esc(a.id)}" ${selected(a)?'checked':''} hidden>`).join('');
 const hook=assets.find(a=>a.id===sel.hook),cta=assets.find(a=>a.id===sel.cta),sells=(sel.selling||[]).map(id=>assets.find(a=>a.id===id)).filter(Boolean);
 const duration=a=>a?(c.active?.()?.parts?.find(p=>p.asset.id===a.id)?.duration??assetDuration(a)):0;
 const h=Number(duration(hook)),b=sells.reduce((n,a)=>n+Number(duration(a)),0),ending=Number(duration(cta)),total=roundSeconds(h+b+ending);
 const missing=[!hook?'A 钩子':'',!sells.length?'B 卖点':'',!cta?'C 收尾':''].filter(Boolean);
 const combo=`<div class="cb-combo" id="cb-combo" style="left:${COMBO_X}px"><header><b>组合 · ${total} 秒</b><span>9:16 · 时长可修改</span></header><div class="cb-slot"><b>A 钩子</b><div>${hook?esc(hook.title):'待选择'}</div></div><div class="cb-slot"><b>B 表达 × 我方事实</b>${sells.map(a=>{const pairs=links.filter(x=>x.referenceId===a.id);return `<section><h4>${esc(a.title)}</h4>${a.origin==='own'?'<p>我方原创表达，后续适配仍需事实依据。</p>':pairs.map(x=>`<p>${!connectionIssues(x,s.product,s.library).length?'✓':'待审阅'} ${esc(x.factId)}：${esc(x.factText)}</p>`).join('')||'<p>尚未连接我方蓝色卡片</p>'}</section>`;}).join('')||'<p>待选择</p>'}</div><div class="cb-slot"><b>C 收尾</b><div>${cta?esc(cta.title):'待选择'}</div></div><div class="cb-strip"><i class="a" style="width:${total?h/total*100:0}%"></i><i class="b" style="width:${total?b/total*100:0}%"></i><i class="c" style="width:${total?ending/total*100:0}%"></i></div><div class="cb-times"><span>0s</span><span>${roundSeconds(h)}s</span><span>${roundSeconds(h+b)}s</span><span>${total}s</span></div><p>${missing.length?'还差：'+missing.join('、'):'先审阅连线，再整合当前组合'}</p><div class="cb-actions"><button data-action="new-recipe">保存组合草稿</button><button class="primary" data-action="integrate">整合已审阅连接</button></div></div>`;
 const anchors=links.map(x=>`<span hidden data-match-ref="${esc(x.referenceId)}" data-match-fact="${esc(x.factId)}" data-match-reviewed="${!connectionIssues(x,s.product,s.library).length}"></span>`).join('');
 return `${renderSellingReview(s)}<p class="sub">绿色卡提供表达参考，蓝色卡提供我方事实。点绿色连线端，再点蓝色连接端；每条匹配需人工审阅。卡片仅展示标题和画面，资料与完整解析可点“详情”查看。</p><div class="cb" id="composer-canvas" data-board-scope="${esc(key)}"><div class="cb-surface"><svg class="cb-lines" aria-hidden="true"></svg>${hidden}${anchors}${cols}${combo}</div></div>`;
}
let boardObserver,boardScroll={top:0,left:0,scope:''};
export function mountComposerBoard(){
 boardObserver?.disconnect();
 const root=document.getElementById('composer-canvas');if(!root)return;
 const surface=root.querySelector('.cb-surface'),combo=root.querySelector('#cb-combo'),line=root.querySelector('.cb-lines');
 let drag=null,suppressClick=false,frame=0;
 const draw=()=>{
  if(!surface||!combo||!line)return;
  const box=surface.getBoundingClientRect(),cb=combo.getBoundingClientRect(),tx=cb.left-box.left,ty=cb.top-box.top+cb.height/2;
  line.setAttribute('width',surface.scrollWidth);line.setAttribute('height',surface.scrollHeight);
  const point=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {x:r.left-box.left+r.width/2,y:r.top-box.top+r.height/2};};
  const path=(from,to,reviewed)=>from&&to?`<path class="${reviewed?'match-reviewed':'match-pending'}" d="M${from.x},${from.y} C${from.x+60},${from.y} ${to.x-60},${to.y} ${to.x},${to.y}"/>`:'';
  const parts=[];
  root.querySelectorAll('[data-match-ref]').forEach(anchor=>{
   const from=point(root.querySelector(`[data-selling-output="${CSS.escape(anchor.dataset.matchRef)}"]`)),to=point(root.querySelector(`[data-selling-input="${CSS.escape(anchor.dataset.matchFact)}"]`));
   const reviewed=anchor.dataset.matchReviewed==='true';parts.push(path(from,to,reviewed));
   const selected=root.querySelector(`input[data-selection][value="${CSS.escape(anchor.dataset.matchRef)}"]`)?.checked;
   if(reviewed&&selected)parts.push(path(to,{x:tx,y:56},true));
  });
  root.querySelectorAll('input[data-selection]:checked').forEach(inp=>{
   const card=root.querySelector(`.cb-card[data-cb-id="${CSS.escape(inp.value)}"]`);if(!card||card.classList.contains('is-reference-b'))return;
   parts.push(path(point(card.querySelector('header')),{x:tx,y:56},true));
  });
  line.innerHTML=parts.join('');
 };
 const layout=()=>{
  if(!surface||drag)return;
  const saved=loadPos(),bottom={H:56,V:56,P:56,C:56},occupied=[];let height=620;
  root.querySelectorAll('.cb-card').forEach(card=>{
   const kind=card.dataset.cbGroup,p=saved[card.dataset.cbId],width=card.offsetWidth,h=card.offsetHeight;
   const left=p&&Number.isFinite(Number(p[0]))?Math.min(COMBO_X-16-width,Math.max(0,Number(p[0]))):COLS[kind].x;
   let top=p&&Number.isFinite(Number(p[1]))?Math.max(56,Number(p[1])):bottom[kind];
   let hit;while((hit=occupied.find(r=>left<r.right+16&&left+width+16>r.left&&top<r.bottom+16&&top+h+16>r.top)))top=hit.bottom+24;
   card.style.left=left+'px';card.style.top=top+'px';occupied.push({left,right:left+width,top,bottom:top+h});bottom[kind]=Math.max(bottom[kind],top+h+24);height=Math.max(height,top+h+28);
  });
  height=Math.max(height,(combo?.offsetTop||0)+(combo?.offsetHeight||0)+28);surface.style.height=height+'px';draw();
 };
 root._cbDraw=draw;root._cbLayout=layout;layout();if(boardScroll.scope===root.dataset.boardScope){root.scrollTop=boardScroll.top;root.scrollLeft=boardScroll.left;}else boardScroll={top:0,left:0,scope:root.dataset.boardScope};
 boardObserver=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(layout);});
 root.querySelectorAll('.cb-card,.cb-combo').forEach(x=>boardObserver.observe(x));
 if(root.dataset.mounted)return;root.dataset.mounted='1';
 root.addEventListener('click',e=>{
  const card=e.target.closest('.cb-card');if(!card)return;
  if(suppressClick){suppressClick=false;return;}
  if(e.target.closest('[data-selling-output],[data-selling-input],details'))return;
  if(e.target.closest('a,input,textarea,select')||(!e.target.closest('[data-cb-select]')&&window.getSelection()?.toString()))return;
  const inp=root.querySelector(`input[data-selection][value="${CSS.escape(card.dataset.cbId)}"]`);
  if(inp){inp.checked=inp.type==='radio'?true:!inp.checked;inp.dispatchEvent(new Event('change',{bubbles:true}));}
 });
 root.addEventListener('pointerdown',e=>{
  const handle=e.target.closest('.cb-drag-handle'),card=handle?.closest('.cb-card');if(!card||e.button!==0)return;
  drag={card,id:card.dataset.cbId,x:e.clientX,y:e.clientY,l:parseFloat(card.style.left)||0,t:parseFloat(card.style.top)||0,moved:false};
  try{handle.setPointerCapture(e.pointerId);}catch{}
 });
 root.addEventListener('pointermove',e=>{
  if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(!drag.moved)return;
  drag.card.classList.add('dragging');drag.card.style.left=Math.max(0,Math.min(COMBO_X-16-drag.card.offsetWidth,drag.l+dx))+'px';drag.card.style.top=Math.max(56,drag.t+dy)+'px';draw();
 });
 const end=e=>{if(!drag)return;const d=drag;drag=null;d.card.classList.remove('dragging');
  if(d.moved){suppressClick=true;const p=loadPos();p[d.id]=[parseFloat(d.card.style.left)||0,parseFloat(d.card.style.top)||56];savePos(p);layout();}
 };
 root.addEventListener('pointerup',end);root.addEventListener('pointercancel',()=>{if(drag){drag.card.classList.remove('dragging');drag=null;layout();}});
 root.addEventListener('scroll',()=>{boardScroll={top:root.scrollTop,left:root.scrollLeft,scope:root.dataset.boardScope};draw();},{passive:true});
}
