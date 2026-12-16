import {copyText} from './clipboard.mjs';
import {downloadText} from './storyboard.mjs';
import {sameCategory} from './reference-suggestions.mjs';
import {HIGH_SCORE,byScore,recommendMatches,topicMatches,topicsFor,matchingInput,matchedRows,codexMatchTask,parseMatch,focusedEvidence} from './reference-match.mjs';
import {factForScript} from './storyboard-facts.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {videoLabel,clipName,secondsLabel,conflictingScenes,sceneSummary} from './reference-labels.mjs';
const unique=a=>[...new Set(a)];
import {buildBank,loadBank,scopeNames} from './reference-bank.mjs';
const count=rows=>unique(rows.map(x=>x.key)).length+' 条 / '+rows.length+' 段';
export function openPicker(s,draft,refs,accept,openReverse){
 const modal=document.createElement('dialog');
 modal.id='reference-picker';
 modal.setAttribute('aria-label','勾选卖点与匹配爆款');
 const product=s.product,available=product.facts.filter(f=>f.text?.trim());
 const checked=new Set(draft.rows.flatMap(r=>r.factIds));
 const labels=new Map();
 const text=r=>[labels.get(r.id)?.split(' ').slice(0,2).join(' '),clipName(r),secondsLabel(r.end-r.start)].filter(Boolean).join(' · ');
 const sourceChecks=new Map(),clipChecks=new Map();
 let index=buildBank(s,refs),bank=refs.slice(),choices=[],matches=[],input,ordered,method='',loading=false;
 const mode=()=>q('[data-mode]').value;
 const scope=()=>index.scopes[mode()]||[];
 const totals=()=>Object.entries(scopeNames).map(([k,v])=>`<option value="${k}">${v} · ${count(index.scopes[k])}</option>`).join('');
 modal.innerHTML=`<div class="rm-head"><div><strong>匹配爆款片段</strong><small>${esc(product.asin)} · ${esc(product.market)}　从已有视频中选择开场、卖点和结尾</small></div><button data-close>返回编排</button></div>
 <div class="rm-main"><section><h3>1　勾选我方卖点</h3>
 ${available.map(f=>`<label class="rm-fact"><input type="checkbox" data-pick value="${esc(f.id)}" ${checked.has(f.id)?'checked':''}><span><b>${esc(f.id)}　${esc(topicsFor(factForScript(f,draft).text).join(' / ')||'商品依据')}</b><small>${esc(factForScript(f,draft).text)}</small></span></label>`).join('')||'<p>请先添加商品依据</p>'}</section>
 <section><h3>2　选择参考视频</h3>
 <select aria-label="参考来源" data-mode>${totals()}</select>
 <label class="rm-check" data-extra><input type="checkbox" data-fill checked>缺少高分参考时，从同类素材库补充</label>
 <div data-info></div><div data-fail role="alert"></div>
 <div class="rm-search"><input data-search type="search" placeholder="搜商品、画面或编号" aria-label="搜索参考素材"><button data-reload>刷新</button></div>
 <div data-sources></div><div data-status aria-live="polite"></div>
 <label>开场画面（可选）<select data-hook></select></label><label>结尾画面（可选）<select data-end></select></label>
 <div class="rm-buttons"><button data-auto>自动匹配</button><button data-task>用 Codex 匹配</button></div>
 <details data-manual><summary>手动指定卖点对应的片段</summary><div data-pairs></div><button data-link>预览手动匹配</button></details>
 <div data-exchange hidden><textarea rows="3" readonly aria-label="Codex 卖点匹配任务"></textarea>
 <div class="rm-buttons"><button data-copy>复制任务</button><button data-save>保存任务 TXT</button></div>
 <textarea rows="4" data-return placeholder="粘贴 Codex 返回的匹配 JSON"></textarea><button data-read>检查匹配结果</button></div></section>
 <section><h3>3　检查对应关系</h3><div data-preview></div></section></div>
 <div class="rm-foot"><span role="status"></span><button data-apply disabled>应用到镜头编排</button></div>`;
 document.body.append(modal);
 const q=k=>modal.querySelector(k),all=k=>[...modal.querySelectorAll(k)];
 const msg=v=>q('[role=status]').textContent=v;
 const selected=()=>all('[data-pick]:checked').map(el=>el.value);

 function reset(){
  input=null;matches=[];ordered=null;q('[data-apply]').disabled=true;q('[data-exchange]').hidden=true;
  const clips=choices.filter(r=>r.kind==='S');
  q('[data-manual]').hidden=!clips.length;
  const previous=new Map(all('[data-pair]').map(el=>[el.dataset.pair,el.value]));
  q('[data-pairs]').innerHTML=selected().map(id=>`<label>${esc(id)} · ${esc(factForScript(available.find(a=>a.id===id),draft).text.slice(0,45))}<select data-pair="${esc(id)}"><option value="">暂不使用</option>${clips.map(a=>`<option value="${esc(a.id)}" ${previous.get(id)===a.id?'selected':''}>${esc(text(a))}</option>`).join('')}</select></label>`).join('')||'先在左侧勾选卖点。';
  q('[data-preview]').textContent='先勾选左侧卖点和中间的视频，再点“自动匹配”。';msg('');
 }
 function options(){
  const enabled=new Set(all('[data-src]:checked').map(el=>el.value));
  const included=new Set(all('[data-clip]:checked').map(el=>el.value));
  choices=scope().filter(x=>enabled.has(x.key)&&(x.ref.kind!=='S'||included.has(x.ref.id))).map(x=>x.ref);
  for(const [query,kind] of [['[data-hook]','H'],['[data-end]','C']]){
   const select=q(query),before=select.options.length?select.value:draft.rows.find(r=>bank.find(a=>a.id===r.referenceId)?.kind===kind)?.referenceId;
   const candidates=choices.filter(r=>r.kind===kind);
   select.innerHTML='<option value="">不添加</option>'+candidates.map(r=>`<option value="${esc(r.id)}">${esc(text(r))}</option>`).join('');
   if(candidates.some(r=>r.id===before))select.value=before;
  }
  q('[data-extra]').hidden=!['current','product'].includes(mode());
  const n=choices.filter(r=>r.kind==='S').length;
  q('[data-status]').textContent='已选 '+enabled.size+' 条视频 · '+n+' 个卖点片段';
  for(const el of all('[data-auto],[data-task]'))el.disabled=!n||loading;
  reset();
 }
 function sources(auto=false){
  const rows=scope(),query=q('[data-search]').value.toLowerCase().trim();
  const groups=new Map();
  for(const r of rows){
   if(!groups.has(r.key))groups.set(r.key,[]);
   groups.get(r.key).push(r);
  }
  const noCurrent=index.current.size?'当前视频还没有可用的卖点片段':'还没有选视频';
  const info=mode()==='current'?(index.current.size?('当前 '+index.current.size+' 条视频，已找到 '+groups.size+' 条拆解'):'尚未选择当前视频'):
   auto?noCurrent+'，先看看'+(mode()==='all'?'同类商品的参考视频':'这款商品以前的视频')+'。':
   mode()==='global'?'勾选想参考的视频。其他商品只借鉴拍法，卖点以你的商品为准。':'';
  q('[data-info]').innerHTML=esc(info)+(openReverse&&(mode()==='current'||auto)?' <button data-reverse>去选择或拆解视频</button>':'');
  const content=[];
  let number=0;
  labels.clear();
  for(const x of index.scopes.all)labels.set(x.ref.id,'同类素材 · '+x.type.label);
  for(const [key,list] of groups){
   const {src,type}=list[0],owners=unique(list.flatMap(x=>[...x.owners]));
   const title=src.title||list[0].ref.title||key;
   const label=videoLabel(src,type,list.map(x=>x.ref)),conflict=conflictingScenes(type,list);
   const tag='视频 '+(++number);
   list.forEach(({ref})=>labels.set(ref.id,tag+' '+label.name));
   const hits=[key,title,label.detail,label.short,type.label,...owners,...list.flatMap(({ref:r})=>[r.title,r.sellingPoint,r.visual])].join(' ').toLowerCase();
   if(query&&!hits.includes(query))continue;
   const selling=list.filter(r=>r.ref.kind==='S');
   const on=sourceChecks.get(key)??(!conflict&&mode()!=='global');
   const clips=selling.map(({ref:r})=>`<label class="rm-check"><input type="checkbox" data-clip value="${esc(r.id)}" ${clipChecks.get(r.id)===false?'':'checked'}><span>${esc(clipName(r)+' · '+secondsLabel(r.end-r.start))}<small>${esc(r.visual||r.evidence||r.text)}</small></span></label>`).join('');
   content.push(`<div class="rm-source"><label class="rm-check"><input data-src type="checkbox" ${on?'checked':''} value="${esc(key)}"><span><strong><i>${tag}</i>${esc(label.short)}</strong><small>${esc(clipName((list.find(x=>x.ref.kind==='H')||list[0]).ref))}</small></span></label>
   ${conflict?'<div class="rm-warning">标题是梳妆台，拆解画面却是沙发，请先核对原片。</div>':''}
   <details><summary>查看片段 · ${selling.length} 个卖点${list.some(r=>r.ref.kind==='H')?' · 有开场':''}${list.some(r=>r.ref.kind==='C')?' · 有结尾':''}</summary>
   <small>${esc(label.detail)}</small>
   ${/^https?:\/\//i.test(src.url)?`<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">查看原视频 ↗</a>`:''}
   <details><summary>原始标题和编号</summary><small>${esc(title)}</small><small>${esc(key)}</small></details>
   <small>${esc(unique(list.map(x=>x.from)).join('、'))} · ${esc(owners.join(' / ')||'未标注商品')}</small>${clips}</details></div>`);
  }
  q('[data-sources]').innerHTML=content.join('')||`<p>${query?'未找到相符的视频，请更换关键词。':mode()==='current'?noCurrent+'。可以选择同类商品或全部视频。':mode()==='all'&&index.category==='unknown'?'商品类目待确认，可到全部拆解库手动选片。':'此范围暂无拆解，可切换参考来源。'}</p>`;
  options();
 }
 async function refresh(first=false){
  if(loading)return;
  loading=true;
  const last=mode();
  for(const el of all('[data-mode],[data-search],[data-reload],[data-auto],[data-task],[data-apply]'))el.disabled=true;
  q('[data-fail]').textContent='正在读取素材库和历史拆解…';
  q('[data-sources]').replaceChildren();
  reset();
  try{
   const data=await loadBank();
   if(!modal.open)return;
   index=buildBank(s,refs,data);
   q('[data-fail]').textContent=data.missing.length?data.missing.join('、')+' 未能读取，可刷新重试。':'';
  }catch(err){q('[data-fail]').textContent='素材读取失败，已保留原列表。可刷新重试。';}
  finally{
   loading=false;
   if(modal.open){
    bank=index.scopes.global.map(x=>x.ref);
    for(const el of all('[data-mode],[data-search],[data-reload]'))el.disabled=false;
    q('[data-mode]').innerHTML=totals();
    q('[data-mode]').value=first?index.initial:last;
    sources(first&&mode()!=='current');
    if(first&&checked.size&&choices.some(a=>a.kind==='S')){try{run();}catch(err){msg(err.message);}}
   }
  }
 }
 function data(){return matchingInput(s,draft,selected(),choices,q('[data-hook]').value,q('[data-end]').value);}
 function show(rows,source){
  const manual=source==='手动匹配';
  const supplied=rows.filter(m=>manual||m.score>=HIGH_SCORE);
  const gaps=input.facts.filter(f=>!supplied.some(m=>m.factId===f.id));
  const extras=!manual&&q('[data-fill]').checked&&!q('[data-extra]').hidden?sameCategory(index,scope().map(x=>x.ref)):[];
  const additions=recommendMatches(gaps,[],{},extras,Math.max(0,20-unique(supplied.map(m=>m.referenceId)).length-Number(!!input.hook)-Number(!!input.ending)));
  const low=rows.filter(m=>m.score<HIGH_SCORE);
  rows=[...supplied,...additions];
  matches=rows;method=source;
  ordered=matchedRows(draft,bank,rows,input.hook,input.ending,s.canvasCreation.imageIds?.length?s.canvasCreation.imageIds:['IMG01']);
  const missing=selected().filter(id=>!rows.some(m=>m.factId===id));
  const unused=choices.filter(r=>r.kind==='S'&&!rows.some(m=>m.referenceId===r.id));
  q('[data-preview]').innerHTML=`<p>${esc(source)}${source==='手动匹配'?' · 保存前请核对原片':' · 高分 ≥ '+HIGH_SCORE+' 分'}${additions.length?' · 同类库补充 '+additions.length+' 组':''}</p>`+ordered.slice().sort((a,b)=>Math.max(0,...rows.filter(m=>m.referenceId===b.referenceId).map(m=>m.score||0))-Math.max(0,...rows.filter(m=>m.referenceId===a.referenceId).map(m=>m.score||0))).map(r=>{
   const a=bank.find(x=>x.id===r.referenceId);
   return `<article><b>${esc(clipName(a))} · ${esc(secondsLabel(a.end-a.start))}</b><small>${esc(labels.get(a.id))} · 原片 ${esc(a.start)}–${esc(a.end)} 秒</small><small>${esc(sceneSummary(a))}</small>
   <details><summary>查看完整拆解与原文</summary><small>${esc(a.visual)}</small><small>${esc(a.translation)}</small><small>${esc(a.text)}</small></details>
   ${rows.filter(m=>m.referenceId===a.id).sort(byScore).map(m=>`<div class="rm-link">${m.supplement?'<strong>同类库补充 · 本地主题匹配</strong>':''}<b>${esc(m.factId)} → ${esc(a.id)}　${m.score==null?'手动指定':m.score+' 分'}</b><small>${esc(focusedEvidence(input.facts.find(f=>f.id===m.factId).text,a))}</small>${esc(m.reason)}</div>`).join('')||'仅参考叙事'}</article>`;
  }).join('')+(low.length?'<details><summary>低于高分线 · 未加入 '+low.length+' 组</summary>'+low.map(m=>'<p>'+esc(m.factId+' → '+clipName(bank.find(a=>a.id===m.referenceId)||{})+' · '+m.score+' 分 · '+m.reason)+'</p>').join('')+'</details>':'')+(missing.length?'<p class="rm-warning">未匹配的卖点不会加入编排，可手动指定片段。'+esc(missing.join('、'))+'</p>':'')+unused.map(r=>'<small>跳过 '+esc(clipName(r))+' · 无对应依据</small>').join('');
  q('[data-apply]').disabled=!rows.length;
  msg(rows.length?'应用后可逐镜换图、修改卖点，保存后更新连线。':'没有可靠匹配，请调整卖点或切换参考。');
 }
 function run(){
  input=data();
  const rows=recommendMatches(input.facts,choices,{},[],20-Number(!!input.hook)-Number(!!input.ending));
  rows.push(...topicMatches(input.facts,choices,{}).filter(m=>m.score<HIGH_SCORE));
  rows.sort((a,b)=>choices.findIndex(x=>x.id===a.referenceId)-choices.findIndex(x=>x.id===b.referenceId));
  show(rows,'自动匹配结果');
 }
 modal.onchange=async ev=>{
  const t=ev.target;
  if(t.matches('[data-mode]')){
   sourceChecks.clear();clipChecks.clear();q('[data-search]').value='';sources();
  }else if(t.matches('[data-src],[data-clip]')){
   if(t.matches('[data-clip]')&&t.checked)t.closest('.rm-source').querySelector('[data-src]').checked=true;
   if(t.matches('[data-clip]'))clipChecks.set(t.value,t.checked);
   const src=t.closest('.rm-source').querySelector('[data-src]');
   sourceChecks.set(src.value,src.checked);
   options();
  }
  else if(t.matches('[data-hook],[data-end],[data-pick],[data-fill],[data-pair]')){
   reset();
   if(!t.matches('[data-pair]')&&!loading&&selected().length&&choices.some(a=>a.kind==='S')){try{run();}catch(err){msg(err.message);}}
  }
 };
 q('[data-search]').oninput=()=>sources();
 modal.onclick=async ev=>{
  const b=ev.target.closest('button');if(!b)return;
  try{
   if(b.matches('[data-reload]'))return refresh();
   if(b.matches('[data-reverse]')){if(openReverse())modal.close();return;}
   if(b.matches('[data-close]'))return modal.close();
   if(b.matches('[data-auto]'))return run();
   if(b.matches('[data-link]')){
    input=data();
    const rows=choices.flatMap(a=>all('[data-pair]').filter(el=>el.value===a.id).map(el=>({
     factId:el.dataset.pair,referenceId:a.id,reason:'手动指定，仅借鉴该片段的表达，商品属性以我方依据为准。'
    })));
    if(!rows.length)throw Error('请为至少一个卖点指定参考片段。');
    return show(rows,'手动匹配');
   }
   if(b.matches('[data-task]')){
    reset();input=data();q('[readonly]').value=codexMatchTask(input);
    q('[data-exchange]').hidden=false;q('[data-return]').value='';
    q('[data-return]').scrollIntoView({block:'nearest'});msg('只做匹配。把任务交给 Codex，再回填 JSON。');
   }
   if(b.matches('[data-copy]'))msg(await copyText(q('[readonly]').value)==='copied'?'已复制匹配任务。':'请选中上方文字复制。');
   if(b.matches('[data-save]'))downloadText(product.asin+'_'+product.market+'_04_Codex卖点匹配_'+input.requestId+'.txt',q('[readonly]').value);
   if(b.matches('[data-read]')){q('[data-apply]').disabled=true;show(parseMatch(data(),q('[data-return]').value),'Codex 匹配');}
   if(b.matches('[data-apply]')){
    if(!input||data().requestId!==input.requestId)throw Error('勾选已变化，请重新匹配。');
    accept(ordered,bank.filter(a=>ordered.some(r=>r.referenceId===a.id)&&!refs.includes(a)),{method,matches,candidateIds:selected(),threshold:HIGH_SCORE});
    modal.close();
   }
  }catch(err){msg(err.message);}
 };
 modal.onclose=()=>modal.remove();
 modal.showModal();refresh(true);
}
