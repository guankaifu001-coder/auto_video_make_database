import {topicsFor,focusedEvidence} from './reference-match.mjs';
import {factForScript} from './storyboard-facts.mjs';
import {scriptStatus} from './storyboard.mjs';
import {autoReferenceFlow,scriptDocument} from './auto-reference-flow.mjs';
import {FLOW_STEPS,flowGraph,flowOrder,factNode,refNode,bindContent,connectSteps,includeReference,moveReference,removeFlowEdge,removeStep,flowEdges,flowRunIssues,connectFlowInput,connectReferenceOrder,compileAgentFlow} from './content-flow.mjs';
import {categoryLibrary} from './library-category.mjs?v=20261209-studio-1';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const port=(id,side)=>`<button class="flow-port flow-${side}" data-flow-port="${side}" data-flow-node="${esc(id)}" aria-label="${esc(id)}${side==='left'?'输入':'输出'}连接点" title="拖到另一个连接点，或依次点击两点"></button>`;
const roles={H:'钩子',S:'卖点',C:'收尾'};
export function installContentCanvas(h){
 const compact=new URLSearchParams(location.search).get('stage')==='flow';
 if(compact)document.body.classList.add('flow-overview');
 document.body.classList.add('content-canvas');
 const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./content-canvas.css',import.meta.url);document.head.append(style);
 const toolbar=document.createElement('section');toolbar.className='flow-toolbar';toolbar.innerHTML=`<button data-storyboard="plan" type="button">编排与审稿</button><button data-storyboard="auto" type="button" id="sb-current">查看文字稿</button><label>添加步骤<select id="flow-step-type">${Object.entries(FLOW_STEPS).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label><button type="button" data-flow="add-step">＋ 添加</button><button type="button" data-flow="auto-proposal">新建推荐方案</button><button type="button" data-flow="toggle-facts">展开全部属性</button><button type="button" data-flow="restore-proposal">恢复上一画布</button><button type="button" data-flow="export-script">导出全部文字脚本</button><button type="button" data-flow="match-panel">匹配与镜头顺序</button><button type="button" data-flow="add-fact">＋ 我方属性</button><button type="button" data-flow="delete-edge" hidden>删除选中连线</button><a class="flow-guide-link" href="canvas-guide.html" target="_blank" rel="noopener">画布教程 ↗</a><small><i class="flow-green"></i>卖点 ↔ 参考匹配 <i class="flow-blue"></i>步骤/Agent输入 <i class="flow-orange"></i>镜头顺序</small><span id="flow-message">每个卖点和参考片段都可独立拖动、连线</span>`;
 document.querySelector('.workspace').append(toolbar);
 let pending=null,drag=null,selectedEdge=null,project='',ignoreClickUntil=0;
 const data=()=>h.data(),graph=()=>flowGraph(data());
 function change(fn){h.change(fn);}
 function message(text){document.querySelector('#flow-message').textContent=text;h.toast(text);}
 function references(){const s=data(),selected=new Set(s.canvasCreation.referenceIds),category=new Set(categoryLibrary(s.library||[],s.product,[...s.sources||[],...s.referenceSources||[]],s.analysisRecords||{}).map(a=>a.id));return (s.library||[]).filter(a=>a.origin!=='own'&&a.origin!=='demo'&&!a.superseded&&(selected.has(a.id)||category.has(a.id)));}
 function sync(){
  const s=data(),c=s.canvasCreation,g=graph(),identity=c.productKey;if(c.autoProposal&&!pending&&!selectedEdge)toolbar.querySelector('#flow-message').textContent='已推荐 '+c.autoProposal.matches.length+' 组主题匹配 · '+(c.targetDuration?c.targetDuration+'秒':'自由时长')+' · '+c.autoProposal.warnings.join('；');const sb=toolbar.querySelector('#sb-current');
  sb.textContent=c.rewriteJob?.status==='running'||c.rewriteJob?.status==='queued'?'正在生成…':c.rewriteResult&&!c.rewriteJob?.applied?'查看返回稿':c.shots?.length?'查看文字稿 · '+c.shots.length+' 镜':'查看文字稿';
  const reverseOption=toolbar.querySelector('option[value=reverse]');if(reverseOption){reverseOption.hidden=references().length>0;reverseOption.disabled=references().length>0;}
  if(project!==identity){pending=null;selectedEdge=null;project=identity;const current=h.nodes();for(let i=current.length-1;i>=0;i--)if(current[i].atomic)current.splice(i,1);}
  const fresh=[...(s.product.facts||[]).filter(f=>f.text?.trim()&&(!c.autoProposal||c.showAllFacts||c.factIds.includes(f.id))).map((f,i)=>({id:factNode(f.id),title:f.id+' · 我方卖点',kind:'own',type:'独立事实',atomic:'fact',sourceId:f.id,x:410,y:130+i*365,state:f.verified?'ready':'draft'})),...references().filter(r=>new URLSearchParams(location.search).get('stage')!=='flow'||!c.referenceIds?.length||c.referenceIds.includes(r.id)).sort((a,b)=>c.referenceIds.indexOf(a.id)-c.referenceIds.indexOf(b.id)).map((r,i)=>({id:refNode(r.id),title:roles[r.kind]+' · '+r.title,kind:'ref',type:'独立参考片段',atomic:'reference',sourceId:r.id,x:850,y:130+i*450,state:r.confirmed?'ready':'draft'}))];
  const current=h.nodes();for(let i=current.length-1;i>=0;i--)if(current[i].atomic&&!fresh.some(n=>n.id===current[i].id))current.splice(i,1);
  for(const row of fresh){let node=current.find(n=>n.id===row.id);if(!node){node={...row,versions:['来源版本'],inputs:[],summary:'',content:''};const p=g.positions[row.id]||s.canvasLayout?.positions?.[row.id];if(p){node.x=p.x;node.y=p.y;}current.push(node);}else{node.title=row.title;node.state=row.state;}}
  for(const [i,id]of g.steps.entries()){const node=current.find(n=>n.id===id);if(!node)continue;node.title=(flowOrder(g).indexOf(id)+1)+'. '+FLOW_STEPS[id];const p=g.positions[id];if(p){node.x=p.x;node.y=p.y;}else{node.x=1300+i*340;node.y=170;}}
  const product=current.find(n=>n.id==='product'),plan=current.find(n=>n.id==='plan');for(const [n,y]of [[product,100],[plan,500]]){const p=g.positions[n.id];n.x=p?.x??60;n.y=p?.y??y;}
  if(compact){
   const facts=current.filter(n=>n.atomic==='fact');
   const references=current.filter(n=>n.atomic==='reference').sort((a,b)=>c.referenceIds.indexOf(a.sourceId)-c.referenceIds.indexOf(b.sourceId));
   const byFact=n=>references.findIndex(a=>g.bindings.some(b=>b.factId===n.sourceId&&b.referenceId===a.sourceId));
   facts.sort((a,b)=>byFact(a)-byFact(b));
   const columns=[facts,references,g.steps.map(id=>current.find(n=>n.id===id)).filter(Boolean)];
   const max=Math.max(...columns.map(x=>x.length));
   columns.forEach((column,index)=>column.forEach((node,i)=>{
    const pos=g.overviewPositions?.[node.id];
    if(node.atomic==='fact'){
     const f=s.product.facts.find(r=>r.id===node.sourceId);
     const relevant=references.filter(a=>g.bindings.some(b=>b.referenceId===a.sourceId&&b.factId===f.id));
     const text=factForScript(f,c).text;
     const evidence=relevant.map(a=>focusedEvidence(text,s.library.find(x=>x.id===a.sourceId)));
     node.evidence=[...new Set(evidence)].join(' / ')||text;
     node.title=f.id+' · '+(topicsFor(node.evidence).slice(0,3).join(' / ')||'我方卖点');
    }else if(node.atomic==='reference'){
     const a=s.library.find(r=>r.id===node.sourceId);
     node.title=a.id.split('-').at(-1)+' · '+roles[a.kind]+' · '+a.title;
    }
    node.x=pos?.x??(100+index*402);node.y=pos?.y??(54+Math.max(0,max-column.length)*69+i*139);
   }));
  }
  const visible=current.filter(visibleNode),width=Math.max(2600,...visible.map(n=>n.x+340)),height=Math.max(1200,...visible.map(n=>n.y+340));const stage=document.querySelector('#stage');stage.style.width=width+'px';stage.style.height=height+'px';
  if(!c.shots?.length&&c.segmentMatches?.length){document.querySelector('#shots').innerHTML=c.segmentMatches.map((r,i)=>{const ref=s.library.find(a=>a.id===r.referenceId);return `<article class="shot"><b>${i+1}</b><div>${esc(ref?.title||r.referenceId)}<small>规划镜头 · 我方卖点 ${esc(r.factIds.join('、')||'未绑定')} · 产品图 ${esc(r.imageIds.join('、')||'未选择')}</small></div><button data-flow="up" data-id="${esc(r.referenceId)}">↑</button><button data-flow="down" data-id="${esc(r.referenceId)}">↓</button></article>`;}).join('');}
 }
 function visibleNode(n){return !!n.atomic||!compact&&['product','plan'].includes(n.id)||graph().steps.includes(n.id);}
 function visual(n){
  const s=data(),c=s.canvasCreation;
  if(compact){
   const inspect='<button data-flow="inspect" data-id="'+esc(n.id)+'">查看与编辑 ↗</button>';
   if(n.atomic==='fact'){
    const f=s.product.facts.find(f=>f.id===n.sourceId);
    const links=graph().bindings.filter(b=>b.factId===f.id);
    const labels=links.map(b=>{
     const match=c.autoProposal?.matches?.find(m=>m.referenceId===b.referenceId&&m.factId===f.id);
     return b.referenceId.split('-').at(-1)+(match?' · '+match.score+' 分':' · 手动');
    });
    return '<p title="'+esc(f.text)+'">'+esc(n.evidence||f.text)+'</p><div><b title="'+esc(c.autoProposal?.method||'按连线匹配')+'">'+esc(labels.join(' / ')||'未匹配')+'</b>'+inspect+'</div>';
   }
   if(n.atomic==='reference'){
    const a=s.library.find(r=>r.id===n.sourceId);
    const links=graph().bindings.filter(b=>b.referenceId===a.id);
    const ids=links.map(b=>b.factId);
    const row=c.segmentMatches?.find(r=>r.referenceId===a.id);
    return '<p title="'+esc(a.visual)+'">'+esc(a.start)+'–'+esc(a.end)+'s · '+esc(a.sellingPoint||a.title)+'<br>'+esc(row?.imageIds?.join(' / ')||'请选择配图')+'</p><div><b>'+esc(ids.join(' / ')||(a.kind==='S'?'未匹配':'叙事'))+'</b>'+inspect+'</div>';
   }
   if(FLOW_STEPS[n.id]){
    const info={match:'核对卖点与参考片段，拖动端口重新连线。',script:'按当前连线生成口播与分段提示词。',review:'逐镜检查商品、配图、口播与时长。',clips:'保存 JPG 和 TXT，交给 Grok Imagine。',mix:'回填下载的视频，在本地混剪。'};
    return '<p>'+esc(info[n.id]||n.title)+'</p><div><b>'+esc(c.targetDuration||40)+' 秒</b><button data-storyboard="plan">检查编排 ↗</button></div>';
   }
  }
  if(n.atomic==='fact'){const f=s.product.facts.find(f=>f.id===n.sourceId),links=graph().bindings.filter(b=>b.factId===f.id);return `<p class="flow-full-text">${esc(f.text)}</p><small>${f.verified?'已核实资料':'待核实，不用于生成主张'} · 匹配 ${links.length} 个参考</small><label class="flow-select"><input type="checkbox" data-flow-fact="${esc(f.id)}" ${c.factIds.includes(f.id)?'checked':''}>用于本条视频</label><button data-flow="inspect" data-id="${esc(n.id)}">编辑本条卖点</button>`;}
  if(n.atomic==='reference'){const ref=s.library.find(a=>a.id===n.sourceId),index=(c.segmentMatches||[]).findIndex(r=>r.referenceId===ref.id),bindings=graph().bindings.filter(b=>b.referenceId===ref.id),recommendations=c.autoProposal?.matches.filter(m=>m.referenceId===ref.id)||[];return `<p class="flow-source">${esc(ref.sourceSnapshot?.title||ref.sourceId||'参考解析')} · ${esc(ref.start??'?')}–${esc(ref.end??'?')}秒</p><p class="flow-full-text">${esc(ref.text||ref.visual||'无可确认原文')}</p>${ref.text&&ref.visual?`<details><summary>画面分析</summary><p>${esc(ref.visual)}</p></details>`:''}${recommendations.map(m=>`<p class="flow-match-score">匹配 ${esc(m.factId)} · ${esc(m.score)} 分<small>${esc(c.autoProposal?.method||'主题匹配')}</small></p>`).join('')}<p class="flow-binding-list">我方卖点：${bindings.map(b=>esc(b.factId)).join('、')||'尚未连接'}</p><small>${ref.confirmed?'已核对原片':'待核对原片'} · ${index>=0?'镜头 '+(index+1):'尚未加入镜头'}</small><div class="flow-card-actions"><button data-flow="${index>=0?'remove-shot':'include'}" data-id="${esc(ref.id)}">${index>=0?'移出镜头':'＋ 加入镜头'}</button>${index>=0?`<button data-flow="up" data-id="${esc(ref.id)}" aria-label="上移镜头">↑</button><button data-flow="down" data-id="${esc(ref.id)}" aria-label="下移镜头">↓</button>`:''}<button data-flow="inspect" data-id="${esc(n.id)}">查看分析</button></div>`;}
  if(n.id==='plan')return `<div class="creative-text-card"><small>本条视频的创作要求</small><h4>${esc(c.goal||'人群、场景与创作目标')}</h4><p>${esc(c.audience||'尚未指定人群')} · ${esc(c.scenario||'尚未指定场景')}</p><p>卖点已拆成独立卡片；从卖点连接参考，再把参考加入镜头。</p><button data-creative-edit="plan">编辑创作要求</button></div>`;
  return null;
 }
 function inspector(id){
  const s=data(),n=h.nodes().find(n=>n.id===id);if(!n?.atomic)return null;
  if(n.atomic==='fact'){const fact=s.product.facts.find(f=>f.id===n.sourceId);return `<h3>${esc(fact.id)} · 我方独立卖点</h3><label>我方资料<textarea data-flow-fact-text="${esc(fact.id)}" rows="7">${esc(fact.text)}</textarea></label><p>修改事实后需要重新核实，并重新审阅受影响脚本。</p><label><input type="checkbox" data-flow-verified="${esc(fact.id)}" ${fact.verified?'checked':''}>我已核对这条商品资料</label><h3>已匹配参考</h3>${graph().bindings.filter(b=>b.factId===fact.id).map(b=>`<p>${esc(s.library.find(a=>a.id===b.referenceId)?.title||b.referenceId)} <button data-flow="unlink" data-a="${esc(fact.id)}" data-b="${esc(b.referenceId)}">取消匹配</button></p>`).join('')||'<p>拖动卡片连接点，可连接多个参考片段。</p>'}`;}
  const ref=s.library.find(r=>r.id===n.sourceId);return `<h3>${esc(ref.title)}</h3><p>${esc(ref.start??'?')}–${esc(ref.end??'?')}秒 · ${esc(roles[ref.kind])}</p><h4>原文</h4><p>${esc(ref.text||'无可确认原文')}</p><h4>画面分析</h4><p>${esc(ref.visual||'未提供')}</p><h4>观察依据</h4><p>${esc(ref.evidence||ref.reason||'未提供')}</p>${/^https?:\/\//.test(ref.sourceSnapshot?.url||'')?`<a href="${esc(ref.sourceSnapshot.url)}#t=${Number(ref.start)||0},${Number(ref.end)||0}" target="_blank" rel="noreferrer">回看原片</a>`:''}<label><input type="checkbox" data-flow-ref-reviewed="${esc(ref.id)}" ${ref.confirmed?'checked':''}>已对照原片核对这个参考片段</label><p>参考只借鉴表达；参考中的容量、性能和促销不作为我方商品事实。</p>`;
 }
 function edges(){return flowEdges(data()).map(e=>({...e,type:e.kind==='binding'?'reference':e.kind==='shot_order'?'shot_order':'data'}));}
 function ports(n){return n.atomic?port(n.id,'left')+port(n.id,'right'):FLOW_STEPS[n.id]?port(n.id,'left')+port(n.id,'right'):'';}
 function decorate(){
  for(const n of h.nodes().filter(visibleNode)){const el=document.querySelector(`[data-node="${CSS.escape(n.id)}"]`);if(!el)continue;el.classList.toggle('flow-content-node',!!n.atomic);el.classList.toggle('flow-step-node',!!FLOW_STEPS[n.id]);el.querySelectorAll('i.port').forEach(p=>p.remove());if(!el.querySelector('[data-flow-port]'))el.insertAdjacentHTML('beforeend',ports(n));if(FLOW_STEPS[n.id]&&!el.querySelector('[data-flow-remove]'))el.querySelector('header').insertAdjacentHTML('beforeend',`<button data-flow-remove="${n.id}" aria-label="移除${FLOW_STEPS[n.id]}步骤">×</button>`);}
  document.querySelectorAll('[data-flow-port]').forEach(el=>el.classList.toggle('pending',pending?.id===el.dataset.flowNode));
 }
 function decorateEdges(){
  const all=edges(),key=edge=>edge?JSON.stringify([edge.kind,edge.a,edge.b]):'';
  const active=selectedEdge?all.findIndex(edge=>key(edge)===key(selectedEdge)):-1;
  if(selectedEdge&&active<0){selectedEdge=null;toolbar.querySelector('[data-flow="delete-edge"]').hidden=true;}
  for(const el of document.querySelectorAll('[data-flow-line]')){const chosen=Number(el.dataset.flowLine)===active;el.classList.toggle('flow-edge-selected',chosen);el.setAttribute('aria-selected',String(chosen));}
 }
 function connect(a,b){try{if(a===b)throw Error('请选择另一张卡片');change(s=>{if(FLOW_STEPS[a]&&FLOW_STEPS[b])connectSteps(s,a,b);else if(FLOW_STEPS[a]||FLOW_STEPS[b])connectFlowInput(s,a,b);else if(a.startsWith('ref:')&&b.startsWith('ref:'))connectReferenceOrder(s,a,b);else bindContent(s,a,b);});pending=null;h.render();message(FLOW_STEPS[a]&&FLOW_STEPS[b]?'执行依赖已保存':FLOW_STEPS[a]||FLOW_STEPS[b]?'内容已接入节点；Agent会沿连线读取上游输入':a.startsWith('ref:')&&b.startsWith('ref:')?'镜头顺序已保存；将镜头链末端连接到Agent即可':'我方卖点匹配已保存');}catch(e){pending=null;message(e.message);decorate();}}
 document.addEventListener('pointerdown',e=>{const p=e.target.closest('[data-flow-port]');if(!p)return;e.preventDefault();e.stopImmediatePropagation();drag={id:p.dataset.flowNode,x:e.clientX,y:e.clientY,moved:false};},true);
 document.addEventListener('pointermove',e=>{if(!drag)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5)drag.moved=true;if(!drag.moved)return;const stage=document.querySelector('#stage').getBoundingClientRect(),source=document.querySelector(`[data-flow-node="${CSS.escape(drag.id)}"][data-flow-port="right"]`)?.getBoundingClientRect();if(!source)return;const zoom=stage.width/document.querySelector('#stage').offsetWidth,x=(source.left+source.width/2-stage.left)/zoom,y=(source.top+source.height/2-stage.top)/zoom,tx=(e.clientX-stage.left)/zoom,ty=(e.clientY-stage.top)/zoom;let preview=document.querySelector('#flow-live-wire');if(!preview){preview=document.createElementNS('http://www.w3.org/2000/svg','path');preview.id='flow-live-wire';preview.setAttribute('fill','none');preview.setAttribute('stroke','#8b93e8');preview.setAttribute('stroke-width','2');preview.setAttribute('pointer-events','none');document.querySelector('#wires').append(preview);}preview.setAttribute('d',`M${x} ${y} C${x+80} ${y},${tx-80} ${ty},${tx} ${ty}`);},true);
 document.addEventListener('pointerup',e=>{if(!drag)return;const start=drag;drag=null;document.querySelector('#flow-live-wire')?.remove();if(start.moved){ignoreClickUntil=Date.now()+350;e.preventDefault();e.stopImmediatePropagation();const p=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-flow-port]');if(p)connect(start.id,p.dataset.flowNode);else message('请把连线拖到另一张卡片的连接点');}},true);
 document.addEventListener('click',e=>{const p=e.target.closest('[data-flow-port]');if(!p)return;e.preventDefault();e.stopImmediatePropagation();if(Date.now()<ignoreClickUntil)return;if(pending&&pending.id!==p.dataset.flowNode){connect(pending.id,p.dataset.flowNode);return;}pending={id:p.dataset.flowNode};message('已选连接点：点击另一张卡片的连接点，Esc 取消');decorate();},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){pending=null;decorate();}});
 document.addEventListener('click',e=>{const line=e.target.closest('[data-flow-edge]');if(line){selectedEdge=edges()[Number(line.dataset.flowEdge)];toolbar.querySelector('[data-flow="delete-edge"]').hidden=false;decorateEdges();message('已选连线；点击“删除选中连线”可移除');return;}const remove=e.target.closest('[data-flow-remove]');if(remove){e.preventDefault();e.stopImmediatePropagation();change(s=>removeStep(s,remove.dataset.flowRemove));return;}const button=e.target.closest('[data-flow]');if(!button)return;e.preventDefault();e.stopImmediatePropagation();try{
  const action=button.dataset.flow,id=button.dataset.id;
  if(action==='add-step'){const step=toolbar.querySelector('select').value;change(s=>{const g=flowGraph(s);if(!g.steps.includes(step))g.steps.push(step);});h.open(step);message('步骤已加入画布；连接点决定它的输入和执行依赖');}
  if(action==='auto-proposal'){let result;change(s=>{result=autoReferenceFlow(s,{newVersion:true});});message(result.status==='ready'?'已按主题匹配并连线，请审阅后运行Agent':result.status==='preserved'?'已保留当前方案与修改；不会自动覆盖，请直接调整连线':'没有高匹配参考，请先勾选视频、回填解析并确认品类');}
  if(action==='export-script'){
   const status=scriptStatus(data());
   if(status.stale||status.pending||status.active){toolbar.querySelector('#sb-current').click();message('请确认当前版本，旧稿不会自动作为新稿导出');return;}
   if(!data().canvasCreation.shots?.length){h.open('match');message('尚无完整脚本，请先审阅匹配并运行产品替换Agent');return;}const blob=new Blob([scriptDocument(data())],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(data().product.asin||'product')+'-完整脚本.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('已导出当前文字脚本，包含我方属性、逐镜画面、文案、图片和匹配依据');}
  if(action==='restore-proposal'){change(s=>{const history=s.canvasCreation.workflowDraftHistory||[];if(!history.length)throw Error('没有上一版画布');const previous=history.at(-1);s.canvasCreation={...previous,workflowDraftHistory:history.slice(0,-1)};});message('已恢复上一版画布');}
  if(action==='toggle-facts'){change(s=>{s.canvasCreation.showAllFacts=!s.canvasCreation.showAllFacts;});button.textContent=data().canvasCreation.showAllFacts?'收起未选属性':'展开全部属性';}
  if(action==='match-panel')h.open('match');
  if(action==='add-fact'){const key='ATTR-'+crypto.randomUUID().slice(0,8);change(s=>{s.product.facts.push({id:key,text:'待核实：请填写我方材质、容量或尺寸等真实属性',verified:false,source:'用户补充商品属性'});s.product.rev++;s.canvasCreation.factIds.push(key);s.canvasCreation.approvedHash=null;s.canvasCreation.matchConfirmation=null;});h.open(factNode(key));}
  if(action==='inspect')h.open(id);
  if(action==='include')change(s=>{includeReference(s,id);s.canvasCreation.sequenceEdited=true;});
  if(action==='remove-shot')change(s=>{s.canvasCreation.sequenceEdited=true;s.canvasCreation.segmentMatches=(s.canvasCreation.segmentMatches||[]).filter(r=>r.referenceId!==id);s.canvasCreation.approvedHash=null;s.canvasCreation.matchConfirmation=null;});
  if(action==='up'||action==='down')change(s=>moveReference(s,id,action==='up'?-1:1));
  if(action==='unlink')change(s=>removeFlowEdge(s,'binding',button.dataset.a,button.dataset.b));
  if(action==='delete-edge'&&selectedEdge){const edge=selectedEdge;change(s=>removeFlowEdge(s,edge.kind,edge.a,edge.b));selectedEdge=null;button.hidden=true;}
 }catch(err){message(err.message);}},true);
 document.addEventListener('change',e=>{const el=e.target;try{
  if(el.hasAttribute('data-flow-fact'))change(s=>{const c=s.canvasCreation;c.factIds=c.factIds.filter(id=>id!==el.dataset.flowFact);if(el.checked)c.factIds.push(el.dataset.flowFact);else{
   const id=el.dataset.flowFact,g=flowGraph(s);
   g.bindings=g.bindings.filter(b=>b.factId!==id);
   g.inputLinks=(g.inputLinks||[]).filter(e=>e.from!==factNode(id));
   for(const row of c.segmentMatches||[])row.factIds=row.factIds.filter(x=>x!==id);
  }c.approvedHash=null;c.matchConfirmation=null;});
  if(el.hasAttribute('data-flow-fact-text'))change(s=>{const f=s.product.facts.find(f=>f.id===el.dataset.flowFactText);f.text=el.value;f.verified=false;s.product.rev++;s.canvasCreation.approvedHash=null;s.canvasCreation.matchConfirmation=null;});
  if(el.hasAttribute('data-flow-verified'))change(s=>{s.product.facts.find(f=>f.id===el.dataset.flowVerified).verified=el.checked;s.product.rev++;s.canvasCreation.approvedHash=null;});
  if(el.hasAttribute('data-flow-ref-reviewed'))change(s=>{const a=s.library.find(a=>a.id===el.dataset.flowRefReviewed);a.confirmed=el.checked;a.rev=(a.rev||0)+1;s.canvasCreation.approvedHash=null;s.canvasCreation.matchConfirmation=null;});
 }catch(err){message(err.message);}});
 return {sync,visible:visibleNode,visual,inspector,edges,decorate,decorateEdges,beforeRun(id){if(!FLOW_STEPS[id])return true;const issues=flowRunIssues(data(),id);if(issues.length){message(issues[0]);h.open(id);return false;}return true;},capturePositions(){const g=graph(),dest=compact?(g.overviewPositions||={}):g.positions;for(const n of h.nodes().filter(visibleNode))dest[n.id]={x:n.x,y:n.y};h.store?.();},order:()=>flowOrder(graph())};
}
