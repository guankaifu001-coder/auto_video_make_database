import {installWeb,installMemberVideo} from './grok-web.mjs?v=20261216-project-1';
import {installClipLibrary} from './clip-library.mjs?v=20261216-project-1';
import {backendBase} from './backend-base.mjs';
import {cachedProductImage} from './our-products.mjs?v=20261210-selection-1';
import {canvasPlanPayload,productionScope,tasksForPlan,segmentImages,generationSettings} from './shot-production.mjs';
import {mixSelectionFingerprint} from './segment-flow.mjs?v=20261211-assessment-repair-1';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={preparing:'准备报价',awaiting_approval:'等待你确认积分',confirming:'核对报价',submitting:'正在提交',running:'生成中',unknown:'状态待查询',needs_attention:'需要处理',downloading:'正在归档',done:'已回到本镜头',failed:'生成失败'};
const btn=(name,act,id='')=>`<button type="button" data-ng="${act}" data-id="${esc(id)}">${name}</button>`;
const opts=(values,current)=>values.map(x=>{const v=typeof x==='string'?x:x.value;return `<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(typeof x==='string'?x:x.label)}</option>`;}).join('');
export const generationHost=(scope='canvas')=>`<section data-shot-generation="${scope}" class="native-generation"><p>正在读取当前镜头的生成任务…</p></section>`;

// A small DOM patch keeps playing video elements and edited controls mounted.
function patch(current,next){
 if(current.nodeType!==next.nodeType||current.nodeName!==next.nodeName){current.replaceWith(next);return next;}
 if(current.nodeType===3){if(current.textContent!==next.textContent)current.textContent=next.textContent;return current;}
 if(current.nodeType!==1)return current;
 const selectValue=next.tagName==='SELECT'?next.value:null;
 for(const a of [...current.attributes])if(!next.hasAttribute(a.name))current.removeAttribute(a.name);
 for(const a of next.attributes)if(current.getAttribute(a.name)!==a.value)current.setAttribute(a.name,a.value);
 const keyed=new Map([...current.children].filter(n=>n.dataset.ngKey).map(n=>[n.dataset.ngKey,n]));
 let cursor=current.firstChild;
 for(const child of [...next.childNodes]){
  let match=child.nodeType===1&&child.dataset.ngKey?keyed.get(child.dataset.ngKey):cursor;
  if(match?.nodeType===1&&match.dataset.ngKey&&match.dataset.ngKey!==child.dataset?.ngKey)match=null;
  if(!match){current.insertBefore(child,cursor);continue;}
  if(match!==cursor)current.insertBefore(match,cursor);
  const patched=patch(match,child);cursor=patched.nextSibling;
 }
 while(cursor){const following=cursor.nextSibling;cursor.remove();cursor=following;}
 if(current.tagName==='SELECT'&&current.value!==selectValue)current.value=selectValue;
 if(current.tagName==='INPUT'&&current.type==='checkbox'&&(current.hasAttribute('data-ng-owner')||current.hasAttribute('data-ng-field')||current.hasAttribute('data-ng-image')||current.hasAttribute('data-grok-image')||current.hasAttribute('data-grok-approve')||current.hasAttribute('data-grok-batch-approve')||current.hasAttribute('data-grok-row')))current.checked=next.checked;
 return current;
}
async function api(path,body){const r=await fetch(backendBase()+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'服务请求失败');return d;}
function clipFor(seg,owner){return seg.versions.find(v=>v.id===owner.mixSelection?.[seg.id]?.clipId)||seg.versions.find(v=>v.reviewed)||seg.versions[0];}
function selectedRows(scope){return (scope.owner.mixOrder||scope.plan.segments.map(s=>s.id)).map(id=>{const seg=scope.plan.segments.find(s=>s.id===id),clip=clipFor(seg,scope.owner);return {segmentId:id,clipId:clip?.id,in:Number(scope.owner.mixSelection?.[id]?.inPoint||0),duration:seg.duration};});}
function mixKey(scope){return mixSelectionFingerprint({planId:scope.plan.id,rows:selectedRows(scope),captions:!!scope.owner.mixCaptions,keepAudio:!!scope.owner.mixKeepAudio});}
export function installShotGeneration(h){
 if(!document.querySelector('[data-shot-generation-style]')){const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('./shot-generation.css?v=20261216-folder-1',import.meta.url);const extras=document.createElement('link');extras.rel='stylesheet';extras.href=new URL('./grok.css?v=20261216-folder-1',import.meta.url);document.head.append(extras);link.dataset.shotGenerationStyle='true';document.head.append(link);}
 let models=[],tasks=[],connected='',lastError='',loading=false,polling=false,started=false;
 const web=installWeb({api,getState:h.getState,imageMedia});
 installClipLibrary({api,getState:h.getState});
 const gx=installMemberVideo({web,render,save,getState:h.getState});
 const drafts=new Map(),keys=new Map();
 const scopeFor=host=>productionScope(h.getState(),host.dataset.shotGeneration);
 function save(){h.persist();h.publish?.();}
 function draft(scope,segment){const key=scope.plan.id+segment.id;if(!drafts.has(key)){const model=models.find(m=>m.model==='seedance_2.5')||models[0];drafts.set(key,{model:model?.model||'',mode:'first_last_frame',ratio:'9:16',resolution:'720p',imageIds:segmentImages(scope.plan,segment).slice(0,1).map(i=>i.id),uploadConsent:false});}const value=drafts.get(key),model=models.find(m=>m.model===value.model)||models.find(m=>m.model==='seedance_2.5')||models[0];if(model){value.model=model.model;const modes=model.modes.filter(m=>['t2v','first_last_frame','m2v'].includes(m.name));if(!modes.some(m=>m.name===value.mode))value.mode=modes[0]?.name;const mode=modes.find(m=>m.name===value.mode),flags=Object.fromEntries((mode?.flags||[]).map(f=>[f.flag,f]));for(const name of ['ratio','resolution']){const vals=flags['--'+name]?.values||[value[name]];value[name]=vals.find(v=>String(v).toLowerCase()===String(value[name]).toLowerCase())||vals[0];}}return value;}
 function taskCard(task){const approve=task.status==='awaiting_approval';return `<article class="ng-task" data-ng-key="task-${task.id}-${esc(task.quoteFingerprint||'pending')}"><b>${esc(labels[task.status]||task.status)}</b><small>${esc(task.settings.modelName||task.settings.model)} · ${task.settings.duration}秒 · ${esc(task.settings.ratio)} · ${esc(task.settings.resolution)}</small><p>${esc(task.message)}</p>${(task.validation?.warnings||[]).map(w=>`<p class="ng-warning">${esc(w)}</p>`).join('')}${approve?`<p>账号：${esc(task.accountName)} · 即梦报价 <b>${task.quote.totalMaxCredits} 积分</b></p><label>本次积分上限<input data-ng-ceiling="${task.id}" type="number" min="${task.quote.totalMaxCredits}" value="${task.quote.totalMaxCredits}"></label><label class="ng-check"><input type="checkbox" data-ng-approve="${task.id}">确认本镜头与本次积分消费</label>${btn('确认积分并生成','submit',task.id)}`:''}${!['preparing','confirming','submitting'].includes(task.status)?btn('查询本任务','refresh',task.id):''}${task.media?`<a href="${backendBase()+task.media.url}?download=1" download>下载生成原片</a>`:''}</article>`;}
 function view(host){
  const scope=scopeFor(host);
  if(!scope)return `<div data-ng-key="empty"><h3>镜头视频生成</h3><button type="button" data-clip-library>从本地视频库重剪</button><p>输入来自当前商品、已审阅脚本和镜头配图；输出直接保存为本镜头的视频版本。</p>${host.dataset.shotGeneration==='canvas'?btn('使用已审阅脚本准备镜头','prepare'): '<p>先确认剧本并准备片段。</p>'}${lastError?`<p role="status" class="ng-warning">${esc(lastError)}</p>`:''}</div>`;
  const {plan,owner,valid,issue}=scope;
  const focus=plan.segments.find(s=>s.id===owner.productionFocus)||plan.segments[0];
  if(!focus)return '<p>没有可制作的镜头。</p>';
  const isGrok=gx.service(scope,focus)==='grok';
  const d=draft(scope,focus),model=models.find(m=>m.model===d.model),mode=model?.modes.find(m=>m.name===d.mode),flags=Object.fromEntries((mode?.flags||[]).map(f=>[f.flag,f]));
  const duration=flags['--duration'];
  const unsupported=duration&&((duration.values?.length&&!duration.values.some(v=>Number(v)===focus.duration))||focus.duration<duration.min||focus.duration>duration.max||(duration.step&&Math.abs((focus.duration-(duration.min||0))/duration.step-Math.round((focus.duration-(duration.min||0))/duration.step))>1e-6));
  const jobs=tasksForPlan(tasks,plan).filter(t=>t.settings.segmentId===focus.id),clip=clipFor(focus,owner),reviewed=plan.segments.filter(s=>clipFor(s,owner)?.reviewed).length;
  return `<div data-ng-key="plan-${plan.id}"><div class="ng-heading"><div class="gx-title"><h3>当前方案 · 镜头制作</h3><button type="button" data-clip-library>从本地视频库重剪</button></div><p>${esc(plan.context.product.name)} · ${plan.segments.length}个镜头 · ${reviewed}个已审片</p><small>画布与六步工作台共用镜头计划、生成任务、视频版本和审片记录</small></div>${!valid?`<div class="ng-warning">${esc(issue)}${host.dataset.shotGeneration==='canvas'?btn('按新审核稿准备镜头','prepare'):''}</div>`:''}<p class="ng-connection">${esc(isGrok?'Grok · 网页会员':connected||'正在检查即梦连接…')}${btn('刷新任务与版本','reload')}</p>${lastError?`<p class="ng-warning" role="status">${esc(lastError)}</p>`:''}${gx.batchPanel(scope)}<nav class="ng-shots">${plan.segments.map(s=>`<button type="button" data-ng="focus" data-id="${s.id}" aria-pressed="${focus.id===s.id}">${esc(s.code)} · ${esc(s.title)}<small>${clipFor(s,owner)?.reviewed?'已审片':clipFor(s,owner)?'待审片':'待生成'}</small></button>`).join('')}</nav><section data-ng-key="shot-${focus.id}" class="ng-shot"><h4>${esc(focus.code)} · ${esc(focus.title)} · ${focus.duration}秒</h4><p>${esc(focus.visual)}</p><p>文案：${esc(focus.text||'无口播')}</p>${gx.toolbar(scope,focus)}${isGrok?gx.panel(scope,focus):`<div data-ng-key="jimeng-${focus.id}"><details><summary>查看本镜头审核指令（修改需回脚本重新审阅）</summary><pre>${esc(focus.prompt)}</pre></details><div class="ng-fields"><label>视频模型<select data-ng-field="model">${opts(models.map(m=>({value:m.model,label:m.displayName})),d.model)}</select></label><label>生成方式<select data-ng-field="mode">${opts([...new Set((model?.modes||[]).filter(m=>['t2v','first_last_frame','m2v'].includes(m.name)).map(m=>m.name))].map(value=>({value,label:{t2v:'文生视频',first_last_frame:'首帧 / 首尾帧',m2v:'多图参考'}[value]})),d.mode)}</select></label><label>画幅<select data-ng-field="ratio">${opts(flags['--ratio']?.values||['9:16'],d.ratio)}</select></label><label>清晰度<select data-ng-field="resolution">${opts(flags['--resolution']?.values||['720p'],d.resolution)}</select></label></div><p class="ng-hint">时长沿用审核稿 ${focus.duration} 秒。${unsupported?'当前模型不支持这一时长，请换模型或回脚本调整。':'先核对模型与图片，获取报价后再确认积分。'}</p><div class="ng-images">${segmentImages(plan,focus).map(i=>`<label><img src="${esc(cachedProductImage(i.url)||i.url)}" alt="${esc(i.id)}本镜头商品图"><span><input type="checkbox" data-ng-image="${esc(i.id)}" ${d.imageIds.includes(i.id)?'checked':''}>${esc(i.id)}</span></label>`).join('')}</div><label class="ng-check"><input type="checkbox" data-ng-field="uploadConsent" ${d.uploadConsent?'checked':''}>允许将本镜头指令和勾选配图上传至当前即梦账号</label><button type="button" data-ng="quote" ${valid&&models.length&&!unsupported?'':'disabled'}>获取本镜头报价（暂不生成）</button><div class="ng-tasks">${jobs.map(taskCard).join('')||'<p>此镜头还没有即梦生成任务。</p>'}</div></div>`}<div data-ng-key="clip-${clip?.id||'none'}" class="ng-output"><h4>本镜头视频版本</h4>${clip?`<video controls preload="metadata" data-ng-key="player-${clip.id}" src="${backendBase()+clip.url}"></video><p>v${clip.version} · ${clip.metadata.duration}秒 · ${clip.metadata.width}×${clip.metadata.height} · ${clip.reviewed?'已人工审片':'待人工审片'}</p><label>选用版本<select data-ng-version>${opts(focus.versions.map(v=>({value:v.id,label:'v'+v.version+' · '+v.metadata.duration+'秒 · '+(v.reviewed?'已审片':'待审片')})),clip.id)}</select></label><label>裁剪起点（秒）<input data-ng-in type="number" min="0" step="0.1" value="${owner.mixSelection?.[focus.id]?.inPoint||0}"></label><label>审片备注<textarea data-ng-note rows="2">${esc(clip.reviewNote||'')}</textarea></label>${valid?btn(clip.reviewed?'撤销本版本审片':'确认本版本可用',clip.reviewed?'unreview':'review',clip.id):''}<a href="${backendBase()+clip.url}?download=1" download>下载本镜头</a><p class="ng-hint">到「素材库 → 视频库 → 原片」查看保存位置及归档状态。</p>`:'<p>Grok 网页完成后，请下载 MP4 并在下方回传。即梦 CLI 生成的片段会自动归档。</p>'}<label>上传本镜头视频<input data-ng-file type="file" accept="video/*" ${valid?'':'disabled'}></label></div></section><section class="ng-mix" data-ng-key="mix-${plan.id}"><h4>审片后合成成片</h4><p>${plan.segments.map(s=>esc(s.code)).join(' → ')} · 共${plan.segments.reduce((n,s)=>n+s.duration,0)}秒</p><label class="ng-check"><input data-ng-owner="mixCaptions" type="checkbox" ${owner.mixCaptions?'checked':''}>烧录脚本文案字幕</label><label class="ng-check"><input data-ng-owner="mixKeepAudio" type="checkbox" ${owner.mixKeepAudio?'checked':''}>保留片段原声</label><label class="ng-check"><input data-ng-owner="mixContinuity" type="checkbox" ${owner.mixContinuity?'checked':''}>我已检查所选版本的商品、场景、声音与镜头衔接</label><button type="button" data-ng="mix" ${valid&&reviewed===plan.segments.length?'':'disabled'}>合成当前方案</button>${owner.nativeMixJob?`<p>混剪任务：${esc(owner.nativeMixStatus||'处理中')}</p>`:''}${owner.mixResult?`<div data-ng-key="result-${owner.mixResult.jobId}"><p>${owner.mixResult.selectionKey===mixKey(scope)?'当前选择的成片':'历史成片（镜头选择已变化）'}</p><video controls preload="metadata" src="${backendBase()+owner.mixResult.videoUrl}"></video><a href="${backendBase()+owner.mixResult.videoUrl}?download=1" download>下载成片 MP4</a><a href="${backendBase()+owner.mixResult.subtitleUrl}?download=1" download>下载 SRT</a><p class="ng-hint">${esc(owner.mixResult.archiveWarning||(owner.mixResult.archive?'保存在 本地视频库 / '+owner.mixResult.archive:'在「素材库 → 视频库 → 成片」查看保存位置'))}</p></div>`:''}</section></div>`;
 }
 function render(){for(const host of document.querySelectorAll('[data-shot-generation]')){const html=view(host);if(host.__ngHTML===html)continue;const template=document.createElement('template');template.innerHTML=html;const next=document.createElement('section');next.append(template.content); // Patch only host children; host belongs to its editor.
  const oldAttrs=[...host.attributes];next.setAttribute('data-shot-generation',host.dataset.shotGeneration);next.className=host.className;patch(host,next);for(const a of oldAttrs)if(!host.hasAttribute(a.name))host.setAttribute(a.name,a.value);host.__ngHTML=html;}}
 async function reload(){if(polling)return;polling=true;try{
  const dreaminaTasks=api('/api/dreamina/generation/tasks').then(r=>{tasks=r.tasks;}).catch(e=>{connected=e.message;});
  let changed=false;
  for(const host of document.querySelectorAll('[data-shot-generation]')){
   const scope=scopeFor(host);if(!scope)continue;
   if(scopeFor(host)?.plan?.id!==scope.plan.id)continue;
   for(const t of tasksForPlan(tasks,scope.plan))if(t.status==='done'&&!t.clip){await api('/api/dreamina/generation/tasks/'+t.id+'/attach',{}).catch(e=>{connected=e.message;});}
   const plan=(await api('/api/segment-plans/'+scope.plan.id)).plan;
   if(scopeFor(host)?.plan.id!==scope.plan.id)continue;
   if(JSON.stringify(scope.plan)!==JSON.stringify(plan)){if(scope.kind==='canvas')scope.owner.plan=plan;else scope.owner.segmentPlan=plan;changed=true;}
   if(scope.owner.nativeMixJob){const before=JSON.stringify([scope.owner.nativeMixStatus,scope.owner.mixResult]);const data=await api('/api/jobs/'+scope.owner.nativeMixJob),job=data.job;scope.owner.nativeMixStatus=job.error||job.status;if(job.status==='done'&&job.result)scope.owner.mixResult={...job.result,jobId:job.id,selectionKey:scope.owner.nativeMixKey};if(before!==JSON.stringify([scope.owner.nativeMixStatus,scope.owner.mixResult]))changed=true;}
  }
  if(changed){save();}await dreaminaTasks;lastError='';render();
 }catch(e){lastError=e.message;render();}finally{polling=false;}}
 async function connect(){if(loading)return;loading=true;started=true;reload();try{const results=await Promise.allSettled([api('/api/dreamina/generation/models'),api('/api/dreamina/status')]);if(results[0].status==='fulfilled')models=results[0].value.models;else lastError=results[0].reason.message;if(results[1].status==='fulfilled'){const account=results[1].value;connected=account.authenticated?'即梦已连接 · '+account.displayName+' · 可用积分 '+(account.availableCredits??'未知'):account.message;}await reload();}finally{loading=false;render();}}
 async function imageMedia(image){const match=new URL(image.url,location.href).pathname.match(/^\/api\/media\/([a-f0-9]{64})$/);if(match)return match[1];const url=cachedProductImage(image.url)||image.url;const response=await fetch(url);if(!response.ok)throw Error('读取镜头配图失败，请检查当前商品图片');let blob=await response.blob();if(!blob.type.startsWith('image/')){const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer()),word=(a,b)=>String.fromCharCode(...bytes.slice(a,b));const type=word(0,4)==='RIFF'&&word(8,12)==='WEBP'?'image/webp':bytes[0]===137&&word(1,4)==='PNG'?'image/png':bytes[0]===255&&bytes[1]===216?'image/jpeg':null;if(!type)throw Error('镜头配图不是可读取的图片');blob=new Blob([blob],{type});}const bitmap=await createImageBitmap(blob);bitmap.close();const r=await fetch(backendBase()+'/api/media',{method:'POST',headers:{'Content-Type':blob.type,'X-File-Type':blob.type,'X-File-Name':encodeURIComponent(image.id+'.png')},body:blob});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'上传配图失败');return data.media.id;}
 document.addEventListener('change',async e=>{const host=e.target.closest('[data-shot-generation]');if(!host)return;try{const scope=scopeFor(host);if(!scope)return;const segment=scope.plan.segments.find(s=>s.id===scope.owner.productionFocus)||scope.plan.segments[0],d=draft(scope,segment),el=e.target;
  if(el.dataset.ngField){
   d[el.dataset.ngField]=el.type==='checkbox'?el.checked:el.value;
   if(el.dataset.ngField!=='uploadConsent')d.uploadConsent=false;
   if(el.dataset.ngField==='mode'){
    if(d.mode==='t2v')d.imageIds=[];
    else if(!d.imageIds.length)d.imageIds=segmentImages(scope.plan,segment).slice(0,1).map(i=>i.id);
   }
   render();
  }
  if(el.dataset.ngImage){d.imageIds=d.imageIds.filter(id=>id!==el.dataset.ngImage);if(el.checked)d.imageIds.push(el.dataset.ngImage);d.uploadConsent=false;render();}
  if(el.hasAttribute('data-ng-version')||el.hasAttribute('data-ng-in')){scope.owner.mixSelection||={};scope.owner.mixSelection[segment.id]={clipId:el.hasAttribute('data-ng-version')?el.value:clipFor(segment,scope.owner)?.id,inPoint:el.hasAttribute('data-ng-in')?Number(el.value):0};scope.owner.mixContinuity=false;save();render();}
  if(el.dataset.ngOwner){scope.owner[el.dataset.ngOwner]=el.checked;if(el.dataset.ngOwner!=='mixContinuity')scope.owner.mixContinuity=false;save();}
  if(el.hasAttribute('data-ng-file')&&el.files[0]){if(!scope.valid)throw Error(scope.issue);const file=el.files[0];if(!file.type.startsWith('video/')||file.size>200*1024*1024)throw Error('请选择200MB以内的视频');const r=await fetch(backendBase()+'/api/media',{method:'POST',headers:{'Content-Type':file.type,'X-File-Type':file.type,'X-File-Name':encodeURIComponent(file.name)},body:file});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'视频上传失败');await api('/api/segments/'+segment.id+'/versions',{mediaId:data.media.id});await reload();}
 }catch(err){h.toast(err.message);}});
 let preparing;
 async function prepare(){
  if(preparing)return preparing;
  preparing=(async()=>{
   const state=h.getState(),payload=canvasPlanPayload(state),fingerprint=payload.context.canvasReview;
   const {plan}=await api('/api/segment-plans',payload);
   if(state!==h.getState()||canvasPlanPayload(h.getState()).context.canvasReview!==fingerprint)throw Error('准备期间脚本已改变，原计划已归档，请重新操作');
   state.canvasCreation.production={fingerprint,plan};save();render();
  })();
  try{await preparing;}finally{preparing=null;}
 }
 const working=new Set();
 document.addEventListener('click',async e=>{const button=e.target.closest('[data-ng]'),host=button?.closest('[data-shot-generation]');if(!host)return;const action=button.dataset.ng,id=button.dataset.id,lock=(scopeFor(host)?.plan.id||host.dataset.shotGeneration)+action+id;if(working.has(lock))return;working.add(lock);button.disabled=true;
 try{
  if(action==='prepare'){await prepare();return;}
  const scope=scopeFor(host);if(!scope)throw Error('请先准备当前审核稿的镜头');const {plan,owner}=scope,segment=plan.segments.find(s=>s.id===owner.productionFocus)||plan.segments[0];
  if(action==='service'||action.startsWith('gx-')){await gx.act(action,id,scope,segment,host,button);return;}
  if(action==='focus'){owner.productionFocus=id;save();render();return;}
  if(action==='reload'){if(gx.service(scope,segment)==='grok')await reload();else await connect();return;}
  if(action==='refresh'){if(!tasksForPlan(tasks,plan).some(t=>t.id===id))throw Error('任务不属于当前方案');await api('/api/dreamina/generation/tasks/'+id+'/refresh',{});await reload();return;}
  if(!scope.valid)throw Error(scope.issue);
  if(action==='quote'){
   const d=structuredClone(draft(scope,segment));if(!d.uploadConsent)throw Error('请先允许上传当前镜头指令与配图');
   const existing=tasksForPlan(tasks,plan).find(t=>t.settings.segmentId===segment.id&&!['done','failed','awaiting_approval','needs_attention'].includes(t.status));if(existing)throw Error('本镜头已有待确认或执行中的任务，请先处理原任务，避免重复提交');
   const chosen=d.imageIds.map(id=>segmentImages(plan,segment).find(i=>i.id===id)).filter(Boolean),mediaIds=[];
   if(d.mode==='first_last_frame'&&(chosen.length<1||chosen.length>2))throw Error('请勾选一张首帧图，或按顺序选择两张首尾帧图。');
   if(d.mode==='m2v'&&!chosen.length)throw Error('请至少选择一张参考图。');
   if(d.mode==='t2v'&&chosen.length)throw Error('文生视频不接收参考图，请取消勾选或切换生成方式');
   for(const image of chosen)mediaIds.push(await imageMedia(image));
   if(!host.isConnected||scopeFor(host)?.plan.id!==plan.id||!scopeFor(host)?.valid||JSON.stringify(draft(scope,segment))!==JSON.stringify(d)||(owner.productionFocus||plan.segments[0].id)!==segment.id)throw Error('上传期间镜头或配置已改变，未创建生成任务');
   const settings=generationSettings(plan,segment,{model:d.model,mode:d.mode,ratio:d.ratio,resolution:d.resolution,uploadConsent:true},mediaIds),signature=JSON.stringify(settings);const previous=tasksForPlan(tasks,plan).find(t=>t.status==='awaiting_approval'&&['segmentId','model','mode','ratio','resolution','duration','prompt'].every(k=>t.settings[k]===settings[k])&&JSON.stringify(t.settings.mediaIds)===JSON.stringify(mediaIds));if(previous){h.toast('相同设置已有报价，请核对原任务；如需更换模型或图片，可修改后重新报价。');render();return;}if(!keys.has(signature))keys.set(signature,crypto.randomUUID());
   const {task}=await api('/api/dreamina/generation/tasks',{settings,idempotencyKey:keys.get(signature)});tasks=[task,...tasks.filter(t=>t.id!==task.id)];keys.delete(signature);h.toast('镜头任务已保存，正在获取报价；尚未提交付费生成');render();return;
  }
  if(action==='submit'){const task=tasksForPlan(tasks,plan).find(t=>t.id===id);if(!task||task.settings.segmentId!==segment.id)throw Error('任务不属于当前镜头');if(!host.querySelector(`[data-ng-approve="${id}"]`)?.checked)throw Error('请核对并勾选本次积分消费确认');await api('/api/dreamina/generation/tasks/'+id+'/submit',{approved:true,quoteFingerprint:task.quoteFingerprint,creditCeiling:Number(host.querySelector(`[data-ng-ceiling="${id}"]`).value)});await reload();return;}
  if(action==='review'||action==='unreview'){const clip=segment.versions.find(v=>v.id===id);if(!clip)throw Error('版本已改变，请刷新');const start=Number(owner.mixSelection?.[segment.id]?.inPoint||0);if(action==='review'&&(start<0||start+segment.duration>clip.metadata.duration+.04))throw Error('视频时长不足，请换版本或调整裁剪');await api('/api/clips/'+id+'/review',{reviewed:action==='review',note:host.querySelector('[data-ng-note]')?.value.trim()||'人工确认：已播放并核对商品外观、动作、文案和声音。'});owner.mixContinuity=false;await reload();return;}
  if(action==='mix'){if(!owner.mixContinuity)throw Error('请先确认所选片段的衔接检查');const rows=selectedRows(scope);for(const row of rows){const s=plan.segments.find(s=>s.id===row.segmentId),clip=clipFor(s,owner);if(!clip?.reviewed)throw Error(s.code+'尚未审片');if(row.in<0||row.in+row.duration>clip.metadata.duration+.04)throw Error(s.code+'视频长度不足或裁剪越界');}const signature=mixKey(scope);if(owner.nativeMixJob&&owner.nativeMixKey===signature&&!['failed','cancelled'].includes(owner.nativeMixStatus))throw Error('这组选择已有混剪任务，请刷新查看原任务');const {job}=await api('/api/jobs',{kind:'mix',payload:{recipeId:plan.context.recipeId,planId:plan.id,productKey:plan.productKey,rows,keepAudio:!!owner.mixKeepAudio,captions:!!owner.mixCaptions},idempotencyKey:crypto.randomUUID()});owner.nativeMixJob=job.id;owner.nativeMixKey=signature;owner.nativeMixStatus=job.status;save();render();}
 }catch(err){lastError=err.message;h.toast(err.message);render();}finally{working.delete(lock);if(button.isConnected){button.disabled=false;if(action.startsWith('gx-')){host.__ngHTML=null;render();}}}});
 let queued=false;new MutationObserver(()=>{if(queued||!document.querySelector('[data-shot-generation]'))return;queued=true;queueMicrotask(()=>{queued=false;render();if(!started&&!loading)connect();});}).observe(document.body,{childList:true,subtree:true});
 setInterval(()=>{if(document.querySelector('[data-shot-generation]')&&!document.hidden)reload();},4000);
 async function transfer(service){
  const scope=productionScope(h.getState(),'canvas');
  if(!scope?.valid)throw Error('请重新确认本稿');
  if(service==='grok')return web.open('canvas');
  scope.owner.videoServices=Object.fromEntries(scope.plan.segments.map(s=>[s.id,'jimeng']));save();render();
 }
 return {render,refresh:reload,prepare,connect,transfer,web};
}
