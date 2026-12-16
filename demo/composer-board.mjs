import {canvasLibrary,renderCanvasLibrary} from './canvas-library.mjs?v=20261209-studio-1';
import {isCanvasFullscreen,renderCanvasStudioHeader} from './canvas-studio.mjs?v=20261209-studio-1';
import {syncCanvasChain,renderPorts,canvasConnections,canvasEdgeActive,canvasEdgeReviewed,curvePath,COMBO_NODE} from './canvas-ports.mjs?v=20261209-match-1';
import {renderAssetSummary} from './asset-details.mjs?v=20261209-studio-1';
import {assetDuration,roundSeconds} from './duration.mjs?v=20261209-duration-1';
import {productSellingCards,sellingConnections,connectionIssues,matchProductKey} from './selling-match.mjs?v=20261210-user-flow-1';
import {renderSellingReview} from './selling-match-ui.mjs?v=20261210-user-flow-1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const POS_KEY='meiying_board_pos_v4_compact';
const COLS={H:{x:16,label:'A · 钩子'},V:{x:272,label:'B · 爆款卖点解析 · 绿色'},P:{x:536,label:'B · 我方产品卖点 · 蓝色'},C:{x:800,label:'C · 收尾'}};
const COMBO_X=1064;
function loadPos(){try{return JSON.parse(localStorage.getItem(POS_KEY)||'{}')||{}}catch{return {}}}
function savePos(p){try{localStorage.setItem(POS_KEY,JSON.stringify(p))}catch{}}
export function renderComposerBoard(c,lib){
 const s=c.state,chain=syncCanvasChain(s),sel=s.selection||{},key=matchProductKey(s.product),links=sellingConnections(s);
 const assets=[...new Map([...(lib||[]),...canvasLibrary(s)].map(a=>[a.id,a])).values()].filter(a=>a&&['H','S','C'].includes(a.kind)&&a.confirmed&&a.origin!=='demo'&&!a.superseded&&(a.kind!=='S'||a.origin!=='own'||(a.createdForProduct&&matchProductKey(a.createdForProduct)===key)||a.adaptationProductKey===key));
 const groups={H:assets.filter(a=>a.kind==='H'),V:assets.filter(a=>a.kind==='S'&&a.origin!=='own'),P:[...productSellingCards(s.product),...assets.filter(a=>a.kind==='S'&&a.origin==='own'&&!(s.product.facts||[]).some(f=>f.id===a.factId))],C:assets.filter(a=>a.kind==='C')};
 const pos=loadPos(),selected=a=>a.kind==='H'?sel.hook===a.id:a.kind==='C'?sel.cta===a.id:(sel.selling||[]).includes(a.id);
 const cols=Object.entries(COLS).map(([group,col])=>{
  const cards=groups[group].map((a,i)=>{
   const fact=a.id.startsWith('FACT-'),on=fact?assets.some(x=>x.kind==='S'&&x.origin==='own'&&x.factId===a.factId&&selected(x))||links.some(x=>x.factId===a.factId&&(sel.selling||[]).includes(x.referenceId)):selected(a),p=pos[a.id]||[col.x,56+i*300];
   const title=fact?a.text:a.title;
   const controls=group==='V'?`<button type="button" data-selling-output="${esc(a.id)}">${s.pendingSellingRef===a.id?'选择蓝卡连接':'● 从此连线'}</button>`:fact?`<button type="button" data-selling-input="${esc(a.factId)}" title="${a.verified?'连接这条我方卖点':'先在详情中核实资料'}">● 连接此卖点</button>${assets.some(x=>x.origin==='own'&&x.factId===a.factId&&selected(x))?`<button type="button" data-cb-own-toggle="${esc(a.factId)}">✓ 已选 · 取消</button>`:''}`:'';
   const body=fact?`<div class="cb-scene"><b>画面展示</b><p>${esc(a.visual||'待补充画面描述（当前仅有产品资料）')}</p></div><details class="asset-full-details"><summary>详情</summary><label class="check"><input type="checkbox" data-product-fact-check="${esc(a.factId)}" ${a.verified?'checked':''}>已有产品资料依据</label><p class="own-fact-full">${esc(a.text)}</p><p>${esc(a.source)}</p><p>${esc(s.product.asin||'')} · ${esc(s.product.market||'')}</p></details>`:renderAssetSummary(a,s);
   return `<article class="cb-card ${group==='V'?'is-reference-b':group==='P'?'is-own-b':''} ${on?'on':''}" data-cb-id="${esc(a.id)}" data-cb-kind="${a.kind}" data-cb-fact-selected="${fact&&on}" data-cb-group="${group}" style="left:${p[0]}px;top:${p[1]}px">${renderPorts(a.id,s.pendingCanvasPort?.productKey===key?s.pendingCanvasPort:null)}<header class="cb-drag-handle"><b>${esc(fact?a.factId:a.id)}</b><span title="${esc(title)}">${esc(title)}</span></header>${body}<div class="cb-card-actions">${controls}${fact?'':`<button type="button" data-cb-select aria-pressed="${on?'true':'false'}">${on?'✓ 已选':'选入组合'}</button>`}</div></article>`;
  }).join('');
  return `<div class="cb-col"><div class="cb-col-title" style="left:${col.x}px">${col.label}</div>${cards||`<p class="cb-empty" style="left:${col.x}px">${group==='P'?'先在01选择我方商品，读取产品卖点。':'暂无已校对的同类素材。'}</p>`}</div>`;
 }).join('');
 const hidden=assets.map(a=>`<input type="${a.kind==='S'?'checkbox':'radio'}" name="cb-${a.kind}" data-selection="${a.kind}" value="${esc(a.id)}" ${selected(a)?'checked':''} hidden>`).join('');
 const hook=assets.find(a=>a.id===sel.hook),cta=assets.find(a=>a.id===sel.cta),sells=(sel.selling||[]).map(id=>assets.find(a=>a.id===id)).filter(Boolean);
 const duration=a=>a?(c.active?.()?.parts?.find(p=>p.asset.id===a.id)?.duration??assetDuration(a)):0;
 const h=Number(duration(hook)),b=sells.reduce((n,a)=>n+Number(duration(a)),0),ending=Number(duration(cta)),total=roundSeconds(h+b+ending);
 const missing=[!hook?'A 钩子':'',!sells.length?'B 卖点':'',!cta?'C 收尾':''].filter(Boolean);
 const combo=`<div class="cb-combo" id="cb-combo" style="left:${COMBO_X}px">${renderPorts(COMBO_NODE,s.pendingCanvasPort?.productKey===key?s.pendingCanvasPort:null)}<header><b>组合 · ${total} 秒</b><span>9:16 · 时长可修改</span></header><div class="cb-slot"><b>A 钩子</b><div>${hook?esc(hook.title):'待选择'}</div></div><div class="cb-slot"><b>B 表达 × 我方事实</b>${sells.map(a=>{const pairs=links.filter(x=>x.referenceId===a.id&&x.adopted!==false);return `<section><h4>${esc(a.title)}</h4>${a.origin==='own'?'<p>我方原创表达，后续适配仍需事实依据。</p>':pairs.map(x=>`<p>${!connectionIssues(x,s.product,s.library).length?'✓':'待审阅'} ${esc(x.factId)}：${esc(x.factText)}</p>`).join('')||'<p>尚未连接我方蓝色卡片</p>'}</section>`;}).join('')||'<p>待选择</p>'}</div><div class="cb-slot"><b>C 收尾</b><div>${cta?esc(cta.title):'待选择'}</div></div><div class="cb-strip"><i class="a" style="width:${total?h/total*100:0}%"></i><i class="b" style="width:${total?b/total*100:0}%"></i><i class="c" style="width:${total?ending/total*100:0}%"></i></div><div class="cb-times"><span>0s</span><span>${roundSeconds(h)}s</span><span>${roundSeconds(h+b)}s</span><span>${total}s</span></div><p>${chain.enabled?(chain.complete?'串联完成，审阅后可整合':esc(chain.issues.join('；'))):(missing.length?'还差：'+missing.join('、'):'从钩子开始串联卖点 → 收尾 → 组合')}</p><div class="cb-actions"><button data-action="new-recipe">保存组合草稿</button><button class="primary" data-action="integrate">整合已审阅连接</button></div></div>`;
 const anchors=links.map(x=>`<span hidden data-match-id="${esc(x.id)}" data-match-ref="${esc(x.referenceId)}" data-match-fact="${esc(x.factId)}" data-match-reviewed="${!connectionIssues(x,s.product,s.library).length}"></span>`).join('');
 return `<section id="canvas-studio" class="canvas-studio ${isCanvasFullscreen()?'is-fullscreen':''}">${renderCanvasLibrary(s)}${renderSellingReview(s)}<p class="sub">从钩子开始，依次串联卖点 → 收尾 → 组合。绿色 → 蓝色表示事实匹配，蓝色 → 下一绿卡表示下一个卖点。只有接入链路的节点进入组合。绿色卡提供表达参考，蓝色卡提供我方事实。每张卡片四边都有连接点；拖动连线或依次点击两个点。匹配与确认：卖点匹配仍需人工审阅，Esc取消。卡片仅展示标题和画面，资料与完整解析可点“详情”查看。</p>${renderCanvasStudioHeader()}<div class="cb" id="composer-canvas" data-board-scope="${esc(key)}" data-canvas-edges="${esc(JSON.stringify(canvasConnections(s).map(e=>({...e,active:canvasEdgeActive(s,e),reviewed:canvasEdgeReviewed(s,e)}))))}"><div class="cb-surface"><svg class="cb-lines" aria-hidden="true"></svg>${hidden}${anchors}${cols}${combo}</div></div></section>`;
}
let boardObserver,boardScroll={top:0,left:0,scope:''};
export function mountComposerBoard(){
 boardObserver?.disconnect();
 const root=document.getElementById('composer-canvas');if(!root)return;
 const surface=root.querySelector('.cb-surface'),combo=root.querySelector('#cb-combo'),line=root.querySelector('.cb-lines');
 let drag=null,wire=null,suppressClick=false,frame=0;
 const geometry=JSON.parse(root.dataset.canvasEdges||'[]');
 const draw=()=>{
  if(!surface||!combo||!line)return;
  const box=surface.getBoundingClientRect(),cb=combo.getBoundingClientRect(),tx=cb.left-box.left,ty=cb.top-box.top+cb.height/2;
  line.setAttribute('width',surface.scrollWidth);line.setAttribute('height',surface.scrollHeight);
  const endpoint=(nodeId,side)=>{const el=root.querySelector(`[data-cb-node="${CSS.escape(nodeId)}"][data-cb-port="${side}"]`);if(!el)return null;const r=el.getBoundingClientRect();return {x:r.left-box.left+r.width/2,y:r.top-box.top+r.height/2,side};};
  const path=(from,to,reviewed,extra='')=>from&&to?`<path ${extra} class="${reviewed?'match-reviewed':'match-pending'}" d="${curvePath(from,to)}"/>`:'';
  const edgePath=(edge,reviewed)=>path(endpoint(edge.from.nodeId,edge.from.side),endpoint(edge.to.nodeId,edge.to.side),reviewed);
  const parts=['<defs><marker id="cb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#64748b"/></marker></defs>'];
  for(const edge of geometry)parts.push(edgePath(edge,edge.active&&edge.reviewed).replace('<path ',`<path marker-end="url(#cb-arrow)" opacity="${edge.active?1:0.3}" `));
  if(wire?.moved)parts.push(path(endpoint(wire.from.nodeId,wire.from.side),{x:wire.x-box.left,y:wire.y-box.top,side:'left'},false,'data-wire-preview="true"'));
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
  if(e.target.closest('[data-cb-port],[data-selling-output],[data-selling-input],details'))return;
  if(e.target.closest('a,input,textarea,select')||(!e.target.closest('[data-cb-select]')&&window.getSelection()?.toString()))return;
  const inp=root.querySelector(`input[data-selection][value="${CSS.escape(card.dataset.cbId)}"]`);
  if(inp){inp.checked=inp.type==='radio'?true:!inp.checked;inp.dispatchEvent(new Event('change',{bubbles:true}));}
 });
 root.addEventListener('pointerdown',e=>{
  const port=e.target.closest('[data-cb-port]');if(port&&e.button===0){e.preventDefault();wire={from:{nodeId:port.dataset.cbNode,side:port.dataset.cbPort},startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,moved:false};return;}
  const handle=e.target.closest('.cb-drag-handle'),card=handle?.closest('.cb-card');if(!card||e.button!==0)return;
  drag={card,id:card.dataset.cbId,x:e.clientX,y:e.clientY,l:parseFloat(card.style.left)||0,t:parseFloat(card.style.top)||0,moved:false};
  try{handle.setPointerCapture(e.pointerId);}catch{}
 });
 root.addEventListener('pointermove',e=>{
  if(wire){wire.x=e.clientX;wire.y=e.clientY;if(!wire.moved&&Math.hypot(e.clientX-wire.startX,e.clientY-wire.startY)>5){wire.moved=true;try{root.setPointerCapture(e.pointerId);}catch{}}draw();return;}
  if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(!drag.moved)return;
  drag.card.classList.add('dragging');drag.card.style.left=Math.max(0,Math.min(COMBO_X-16-drag.card.offsetWidth,drag.l+dx))+'px';drag.card.style.top=Math.max(56,drag.t+dy)+'px';draw();
 });
 const end=e=>{
  if(wire){const current=wire;wire=null;draw();if(current.moved){let target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-cb-port]');if(!target||!root.contains(target)){target=[...root.querySelectorAll('[data-cb-port]')].map(el=>{const r=el.getBoundingClientRect();return {el,d:Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)};}).filter(x=>x.d<=24&&x.el.dataset.cbNode!==current.from.nodeId).sort((a,b)=>a.d-b.d)[0]?.el;}if(target)root.dispatchEvent(new CustomEvent('cb-connect-ports',{bubbles:true,detail:{from:current.from,to:{nodeId:target.dataset.cbNode,side:target.dataset.cbPort}}}));}return;}
  if(!drag)return;const d=drag;drag=null;d.card.classList.remove('dragging');
  if(d.moved){suppressClick=true;const p=loadPos();p[d.id]=[parseFloat(d.card.style.left)||0,parseFloat(d.card.style.top)||56];savePos(p);layout();}
 };
 root._cancelWire=()=>{wire=null;draw();};
 root.addEventListener('pointerup',end);root.addEventListener('pointercancel',()=>{wire=null;draw();if(drag){drag.card.classList.remove('dragging');drag=null;layout();}});
 root.addEventListener('scroll',()=>{boardScroll={top:root.scrollTop,left:root.scrollLeft,scope:root.dataset.boardScope};draw();},{passive:true});
}
