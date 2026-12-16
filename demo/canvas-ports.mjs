import {canvasLibrary} from './canvas-library.mjs?v=20261209-studio-1';
import {categoryOfProduct} from './library-category.mjs?v=20261209-studio-1';
import {connectSelling,connectionIssues,sellingConnections,matchProductKey} from './selling-match.mjs?v=20261210-user-flow-1';
export const COMBO_NODE='__COMBO__';
export const PORT_SIDES=['top','right','bottom','left'];
const sideNames={top:'上',right:'右',bottom:'下',left:'左'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderPorts(nodeId,pending){return PORT_SIDES.map(side=>`<button type="button" class="cb-port cb-port-${side} ${pending?.nodeId===nodeId&&pending?.side===side?'is-pending':''}" data-cb-port="${side}" data-cb-node="${esc(nodeId)}" aria-label="${esc(nodeId)} ${sideNames[side]}连接点" title="${sideNames[side]}连接点：拖动连线，或依次点击两个点"></button>`).join('');}
export function canvasConnections(state){return (state.canvasConnections||[]).filter(e=>e.productKey===matchProductKey(state.product)&&(e.kind!=='match'||sellingConnections(state).some(x=>x.id===e.matchId&&x.adopted!==false)));}
function resolveNode(state,id){
 if(id===COMBO_NODE)return {id,type:'combo'};
 const fact=(state.product.facts||[]).find(f=>'FACT-'+f.id===id);if(fact)return {id,type:'fact',factId:fact.id};
 const asset=canvasLibrary(state).find(a=>a.id===id&&a.confirmed&&a.origin!=='demo');
 if(!asset)throw Error('卡片已变化或不属于当前商品品类，请刷新后重新连线');
 return {id,type:asset.kind==='S'&&asset.origin!=='own'?'reference':'asset',asset};
}
const nodeRole=n=>n.type==='fact'?'S':n.asset?.kind;
function factReferences(state,node){
 return sellingConnections(state).filter(x=>x.factId===node.factId&&x.adopted!==false);
}
function selectNode(state,node){
 if(node.type==='fact'){
  const fact=state.product.facts.find(f=>f.id===node.factId);if(!fact?.verified)throw Error('先在蓝色卡片详情中核实产品资料，再连线');
  const links=factReferences(state,node);
  if(links.length){for(const link of links){const issues=connectionIssues({...link,reviewed:true},state.product,state.library);if(issues.length)throw Error(issues[0]+'，请重新核对卖点匹配');if(!state.selection.selling.includes(link.referenceId))state.selection.selling.push(link.referenceId);}return;}
  // No comparable reference is required for a verified own-product fact.
  let asset=state.library.find(a=>a.kind==='S'&&a.origin==='own'&&a.confirmed&&!a.superseded&&a.factId===fact.id&&a.text===fact.text&&a.createdForProduct&&matchProductKey(a.createdForProduct)===matchProductKey(state.product));
  if(!asset){const id='S'+String(Math.max(0,...state.library.filter(a=>a.kind==='S').map(a=>Number(a.id.slice(1))||0))+1).padStart(2,'0');asset={id,kind:'S',rev:1,origin:'own',confirmed:true,adapted:false,createdForProduct:structuredClone(state.product),categoryKey:categoryOfProduct(state.product).id,factId:fact.id,title:fact.text,text:fact.text,visual:'',sourceId:null,reason:fact.source||'当前商品已核实资料'};state.library.push(asset);}
  if(!state.selection.selling.includes(asset.id))state.selection.selling.push(asset.id);return;
 }
 const asset=node.asset;if(asset.kind==='H')state.selection.hook=asset.id;else if(asset.kind==='C')state.selection.cta=asset.id;else if(!state.selection.selling.includes(asset.id))state.selection.selling.push(asset.id);
}
function sellingIds(state,node){
 if(nodeRole(node)!=='S')return [];
 if(node.type!=='fact')return [node.id];
 const links=factReferences(state,node);if(links.length)return [...new Set(links.map(x=>x.referenceId))];
 return state.selection.selling.filter(id=>{const a=state.library.find(a=>a.id===id);return a?.origin==='own'&&a.factId===node.factId;});
}
function orderSelling(state,edges){
 const ids=[...state.selection.selling],next=new Map(ids.map(id=>[id,new Set()])),degrees=new Map(ids.map(id=>[id,0]));
 for(const edge of edges){if(edge.kind!=='sequence')continue;const a=resolveNode(state,edge.from.nodeId),b=resolveNode(state,edge.to.nodeId);
  for(const first of sellingIds(state,a))for(const second of sellingIds(state,b))if(first!==second&&next.has(first)&&next.has(second)&&!next.get(first).has(second)){next.get(first).add(second);degrees.set(second,degrees.get(second)+1);}
 }
 const result=[],ready=ids.filter(id=>degrees.get(id)===0);
 while(ready.length){const id=ready.shift();result.push(id);for(const other of next.get(id)){degrees.set(other,degrees.get(other)-1);if(!degrees.get(other))ready.push(other);}}
 if(result.length!==ids.length)throw Error('卖点连线形成循环，请保留单向的播放顺序');state.selection.selling=result;
}
export function canvasChain(state){
 const edges=canvasConnections(state),enabled=(state.canvasChainProducts||[]).includes(matchProductKey(state.product))||edges.some(e=>e.kind==='sequence');
 if(!enabled)return {enabled:false,complete:false,selection:state.selection||{hook:'',selling:[],cta:''},nodeIds:[],edgeIds:[],issues:[]};
 const valid=edges.filter(e=>{try{resolveNode(state,e.from.nodeId);resolveNode(state,e.to.nodeId);return true;}catch{return false;}});
 const hooks=valid.map(e=>e.from.nodeId).filter(id=>{try{return nodeRole(resolveNode(state,id))==='H';}catch{return false;}});
 const root=hooks.includes(state.selection?.hook)?state.selection.hook:hooks[0],reachable=new Set(),visit=id=>{if(reachable.has(id))return;reachable.add(id);for(const e of valid.filter(e=>e.from.nodeId===id))visit(e.to.nodeId);};if(root)visit(root);
 const active=valid.filter(e=>reachable.has(e.from.nodeId)&&reachable.has(e.to.nodeId));
 const degrees=new Map([...reachable].map(id=>[id,0]));for(const e of active)degrees.set(e.to.nodeId,degrees.get(e.to.nodeId)+1);
 const ready=[...reachable].filter(id=>!degrees.get(id)),order=[];while(ready.length){const id=ready.shift();order.push(id);for(const e of active.filter(e=>e.from.nodeId===id)){degrees.set(e.to.nodeId,degrees.get(e.to.nodeId)-1);if(!degrees.get(e.to.nodeId))ready.push(e.to.nodeId);}}
 const selection={hook:root||'',selling:[],cta:''};for(const id of order){const n=resolveNode(state,id);if(nodeRole(n)==='C')selection.cta=id;if(nodeRole(n)!=='S')continue;
 if(n.type!=='fact'){if(!selection.selling.includes(id))selection.selling.push(id);continue;}
 if(active.some(e=>e.kind==='match'&&e.to.nodeId===id))continue;
 const own=state.library.find(a=>a.origin==='own'&&a.factId===n.factId&&a.confirmed&&!a.superseded&&a.createdForProduct&&matchProductKey(a.createdForProduct)===matchProductKey(state.product));if(own&&!selection.selling.includes(own.id))selection.selling.push(own.id);
 }
 const issues=[];if(!root)issues.push('请从钩子开始连接');if(!selection.selling.length)issues.push('请串联至少一个卖点');if(!selection.cta)issues.push('请将卖点连接到收尾');if(!active.some(e=>e.from.nodeId===selection.cta&&e.to.nodeId===COMBO_NODE))issues.push('请将收尾连接到组合');
 if(order.length!==reachable.size)issues.push('连线形成循环');
 const terminals=[...reachable].filter(id=>id!==COMBO_NODE&&!active.some(e=>e.from.nodeId===id));if(terminals.length&&reachable.has(COMBO_NODE))issues.push('还有分支未连接到收尾与组合');
 return {enabled:true,complete:!issues.length,selection,nodeIds:order,edgeIds:active.map(e=>e.id),issues};
}
export function syncCanvasChain(state){const chain=canvasChain(state);if(chain.enabled)state.selection=chain.selection;return chain;}
function checkCycles(state){const edges=canvasConnections(state),visiting=new Set(),done=new Set();const visit=id=>{if(visiting.has(id))throw Error('连线形成循环，请保留单向播放顺序');if(done.has(id))return;visiting.add(id);for(const e of edges.filter(e=>e.from.nodeId===id))visit(e.to.nodeId);visiting.delete(id);done.add(id);};for(const e of edges)visit(e.from.nodeId);}
function connectDraftPorts(state,first,second){
 if(!PORT_SIDES.includes(first?.side)||!PORT_SIDES.includes(second?.side))throw Error('请选择卡片的连接点');
 if(first.nodeId===second.nodeId)throw Error('不能将卡片连接到自身');
 const a=resolveNode(state,first.nodeId),b=resolveNode(state,second.nodeId);let from=first,to=second,kind,id,matchId;
 state.selection||={hook:'',selling:[],cta:''};state.selection.selling||=[];
 if(a.type==='reference'&&b.type==='fact'){
  const ref=a.type==='reference'?a:b,fact=a.type==='fact'?a:b,match=connectSelling(state,ref.id,fact.factId);kind='match';matchId=match.id;id='match:'+match.id;
  if(a.type!=='reference')[from,to]=[second,first];if(!state.selection.selling.includes(ref.id))state.selection.selling.push(ref.id);
 }else if(a.type==='combo'||b.type==='combo'){
  const node=a.type==='combo'?b:a;if(a.type==='combo')[from,to]=[second,first];
  if(node.type==='fact'){
   const links=factReferences(state,node);if(links.some(x=>connectionIssues(x,state.product,state.library).length))throw Error('先人工审阅这条蓝色卖点的匹配，再接入组合');
  }
  selectNode(state,node);kind=node.type==='fact'?'factSelection':'selection';id=kind+':'+node.id;
 }else{
  const ar=nodeRole(a),br=nodeRole(b);
  if(ar==='H'&&br==='C'||ar==='C'&&br==='H')throw Error('钩子和收尾之间还需要至少一个卖点');
  if(ar==='H'&&br==='S'||ar==='S'&&br==='C'||ar==='S'&&br==='S'){selectNode(state,a);selectNode(state,b);}
  else if(br==='H'&&ar==='S'||br==='S'&&ar==='C'){[from,to]=[second,first];selectNode(state,b);selectNode(state,a);}
  else throw Error('请按钩子 → 卖点 → 收尾连接，或连接到右侧组合');
  kind='sequence';id='sequence:'+from.nodeId+':'+to.nodeId;
 }
 const edge={id,kind,matchId,productKey:matchProductKey(state.product),from:{nodeId:from.nodeId,side:from.side},to:{nodeId:to.nodeId,side:to.side}};
 const old=state.canvasConnections.findIndex(x=>x.productKey===edge.productKey&&x.id===id);if(old>=0)state.canvasConnections[old]=edge;else state.canvasConnections.push(edge);
 const active=canvasConnections(state).filter(e=>{try{const x=resolveNode(state,e.from.nodeId),y=resolveNode(state,e.to.nodeId);return [x,y].every(n=>nodeRole(n)!=='H'||n.id===state.selection.hook)&&[x,y].every(n=>nodeRole(n)!=='C'||n.id===state.selection.cta);}catch{return false;}});
 checkCycles(state);orderSelling(state,active);if(kind==='sequence')state.canvasChainProducts=[...new Set([...(state.canvasChainProducts||[]),matchProductKey(state.product)])];syncCanvasChain(state);state.pendingCanvasPort=null;state.pendingSellingRef=null;return edge;
}
export function connectCanvasPorts(state,first,second){
 const draft={...state,library:[...state.library||[]],selection:structuredClone(state.selection||{hook:'',selling:[],cta:''}),sellingConnections:structuredClone(state.sellingConnections||[]),canvasConnections:structuredClone(state.canvasConnections||[])};
 const edge=connectDraftPorts(draft,first,second);Object.assign(state,{library:draft.library,selection:draft.selection,sellingConnections:draft.sellingConnections,canvasConnections:draft.canvasConnections,canvasChainProducts:draft.canvasChainProducts,pendingCanvasPort:null,pendingSellingRef:null});return edge;
}
export function canvasEdgeActive(state,edge){
 const chain=canvasChain(state);if(chain.enabled)return chain.edgeIds.includes(edge.id);
 try{return [resolveNode(state,edge.from.nodeId),resolveNode(state,edge.to.nodeId)].every(n=>{const role=nodeRole(n);return role==='H'?state.selection.hook===n.id:role==='C'?state.selection.cta===n.id:role==='S'?sellingIds(state,n).some(id=>state.selection.selling.includes(id)):true;});}catch{return false;}
}
export function canvasEdgeReviewed(state,edge){
 try{return [resolveNode(state,edge.from.nodeId),resolveNode(state,edge.to.nodeId)].every(n=>{
  const matches=n.type==='fact'?factReferences(state,n):n.type==='reference'?sellingConnections(state).filter(x=>x.referenceId===n.id):[];
  if(n.type==='reference'&&!matches.length)return false;if(n.type==='fact'&&!state.product.facts.find(f=>f.id===n.factId)?.verified)return false;
  return matches.every(x=>!connectionIssues(x,state.product,state.library).length);
 });}catch{return false;}
}
export function curvePath(from,to){
 const normal={top:[0,-1],right:[1,0],bottom:[0,1],left:[-1,0]},a=normal[from.side]||[1,0],b=normal[to.side]||[-1,0],bend=Math.max(45,Math.min(150,Math.hypot(to.x-from.x,to.y-from.y)/3));
 return `M${from.x},${from.y} C${from.x+a[0]*bend},${from.y+a[1]*bend} ${to.x+b[0]*bend},${to.y+b[1]*bend} ${to.x},${to.y}`;
}
export function installCanvasPorts(h){
 let ignoreClickUntil=0;
 document.addEventListener('pointerdown',e=>{if(e.target.closest('[data-cb-port]'))ignoreClickUntil=0;});
 const connect=(from,to)=>{const s=h.getState();try{connectCanvasPorts(s,from,to);h.persist();h.render();h.toast('连接已建立，脚本顺序已同步；参考卖点匹配仍需人工审阅');}catch(err){s.pendingCanvasPort=null;h.persist();h.render();h.toast(err.message);}};
 document.addEventListener('cb-connect-ports',e=>{ignoreClickUntil=Date.now()+300;connect(e.detail.from,e.detail.to);});
 document.addEventListener('click',e=>{
  const own=e.target.closest('[data-cb-own-toggle]');if(own){const s=h.getState();s.selection.selling=s.selection.selling.filter(id=>{const a=s.library.find(a=>a.id===id);return !(a?.origin==='own'&&a.factId===own.dataset.cbOwnToggle);});h.persist();h.render();return;}
  const port=e.target.closest('[data-cb-port]');if(!port)return;e.preventDefault();e.stopPropagation();if(e.detail!==0&&Date.now()<ignoreClickUntil)return;
  const s=h.getState(),next={nodeId:port.dataset.cbNode,side:port.dataset.cbPort},pending=s.pendingCanvasPort;
  if(pending?.productKey===matchProductKey(s.product)){connect(pending,next);return;}
  s.pendingCanvasPort={...next,productKey:matchProductKey(s.product)};h.persist();h.render();h.toast('已选择连接点，请点击另一张卡片的连接点；Esc取消');
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.querySelector('#composer-canvas')?._cancelWire?.();const s=h.getState();if(s.pendingCanvasPort){s.pendingCanvasPort=null;h.persist();h.render();}}});
}
