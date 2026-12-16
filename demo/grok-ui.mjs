import {backendBase} from './backend-base.mjs';
import {cachedProductImage} from './our-products.mjs?v=20261210-selection-1';
import {segmentImages} from './shot-production.mjs';

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modeNames={text:'文生视频',first:'单图首帧',frames:'首帧与尾帧',references:'多图参考'};
const voiceNames={'':'仅环境声',auto:'按原文口播',eve:'Eve · 原文口播',leo:'Leo · 原文口播'};
const statusNames={submitting:'正在提交',running:'生成中',downloading:'正在归档',done:'已回填',failed:'失败',paused:'查询暂停',unknown:'待核对',archived:'已停止跟进'};
const busy=t=>['submitting','running','downloading','paused','unknown'].includes(t.status);
const dollars=cents=>'$'+(cents/100).toFixed(2);
const local=()=>['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='3014';
const settingsButton='<button type="button" data-grok-open>Grok 设置</button>';
const field=(name,label,values,current,labels={})=>`<label>${label}<select data-grok-field="${name}">${values.map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(labels[v]||v)}</option>`).join('')}</select></label>`;
const apiPath='/api/grok/';

export function grokLimits(model,d,shot){
 const modes=['text','first',...(model.frames?['frames']:[]),...(model.maxRefs?['references']:[])];
 const voices=shot.text?['','auto',...model.voices]:[''];
 const hd=model.fullHD&&!['frames','references'].includes(d.mode)&&!model.voices.includes(d.voice);
 const sizes=hd?['480p','720p','1080p']:['480p','720p'];
 const counts={text:[0,0],first:[1,1],frames:[2,2],references:[1,model.maxRefs]};
 return {modes,voices,sizes,count:counts[d.mode]||[0,0],maxTime:d.mode==='references'?model.refSeconds:15};
}

function installSettings(request,update){
 const dialog=document.createElement('dialog');
 dialog.className='grok-dialog';
 dialog.setAttribute('aria-labelledby','grok-title');
 dialog.innerHTML=`<div class="gx-title"><div><small>视频生成服务</small><h2 id="grok-title">连接 Grok</h2></div><button data-gx-close type="button" aria-label="关闭设置">×</button></div>
 <p>在 <a href="https://console.x.ai/" target="_blank" rel="noopener noreferrer">xAI 控制台 ↗</a> 创建 API Key，确认团队已开通视频模型和 API 额度。</p>
 <div class="gx-state" data-gx-state>正在读取本机配置…</div>
 <form autocomplete="off" method="dialog">
  <label data-gx-input>xAI API Key<input type="password" name="grok-token" autocomplete="new-password" spellcheck="false" autocapitalize="off" placeholder="xai-…" maxlength="512" required></label>
  <p class="gx-help">仅查询可用视频模型，不上传商品、不生成视频。验证成功后密钥由本机 Windows 账户加密保存，不写入项目或备份。</p>
  <p role="status" data-gx-message></p>
  <div class="gx-buttons"><button type="submit" class="gx-primary">验证并保存</button><button type="button" data-gx-check>重新验证</button><button type="button" data-gx-clear>移除密钥</button></div>
 </form>
 <div class="gx-foot"><span>下一步</span> 确认脚本 → 生成视频 → 选择 Grok → 预览费用</div>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),input=q('input'),notice=q('[data-gx-message]'),status=q('[data-gx-state]'),form=q('form');
 let working=false;
 function describe(data){
  const names=data.catalog.filter(m=>data.available.includes(m.id)).map(m=>m.name);
  status.textContent=data.verified?'上次验证通过 · '+names.join(' / ')+(data.verifiedAt?' · '+new Date(data.verifiedAt*1000).toLocaleString('zh-CN'):''):data.configured?'已读取密钥，请验证可用模型':'尚未配置 · 可先在镜头里预览参数和费用';
  status.classList.toggle('verified',data.verified);
  q('[data-gx-input]').hidden=input.disabled=data.source==='environment';
  q('[type=submit]').hidden=input.disabled;
  q('[data-gx-check]').hidden=!data.configured;
  q('[data-gx-clear]').hidden=!data.configured||input.disabled;
  input.placeholder=data.configured?'如需更换，请粘贴新的密钥':'xai-…';
  update(data);
 }
 async function run(action,body){
  if(working)return;
  working=true;
  form.querySelectorAll('button').forEach(b=>b.disabled=true);
  notice.textContent=action==='status'?'':action==='clear'?'正在移除…':'正在查询 xAI 模型权限…';
  notice.classList.remove('error');
  try{
   const data=await request(apiPath+action,body);
   describe(data);
   notice.textContent=action==='status'?'':action==='clear'?'已从本机移除。':'验证成功，可以在镜头里选择 Grok。';
  }catch(err){notice.classList.add('error');notice.textContent=err.message||'工作台后台暂时无法连接';}
  finally{form.querySelectorAll('button').forEach(b=>b.disabled=false);working=false;}
 }
 function open(){
  if(!dialog.open)dialog.showModal();
  if(!local()){
   status.textContent='请在服务电脑使用 http://127.0.0.1:3014/ 设置密钥。';
   form.hidden=true;return;
  }
  run('status');input.focus();
 }
 form.addEventListener('submit',e=>{
  e.preventDefault();
  const apiKey=input.value.trim();input.value='';
  if(!apiKey.startsWith('xai-')){notice.textContent='请使用 xAI 控制台的 xai- 开头密钥。';return;}
  run('config',{apiKey});
 });
 q('[data-gx-check]').onclick=()=>run('verify',{});
 q('[data-gx-clear]').onclick=()=>{if(confirm('移除密钥后，未完成的任务会暂停回填。确定移除？'))run('clear',{confirmed:true});};
 q('[data-gx-close]').onclick=()=>dialog.close();
 dialog.onclose=()=>{input.value='';};
 document.addEventListener('click',e=>{if(e.target.closest('[data-grok-open]'))open();});
 if(window.top===window&&new URLSearchParams(location.search).get('grok')==='1')open();
}

function taskCard(t){
 const s=t.settings,check=['paused','running'].includes(t.status);
 return `<article class="ng-task gx-task" data-ng-key="gx-${esc(t.id)}">
 <b>Grok · ${esc(statusNames[t.status]||t.status)}${t.status==='running'&&Number.isFinite(t.progress)?' '+t.progress+'%':''}</b>
 <small>${esc(s.model)} · ${s.duration} 秒 · ${esc(s.ratio)} · ${esc(s.resolution)}</small>
 <p>${esc(t.message)}</p>
 ${t.requestId?`<small>任务号 ${esc(t.requestId)}</small>`:''}
 ${check?`<button data-ng="gx-refresh" data-id="${esc(t.id)}">查询原任务</button>`:''}
 ${['unknown','paused'].includes(t.status)?`<details><summary>已核对用量，处理原任务</summary>${t.status==='unknown'?'<label>已知 xAI 任务号时可恢复查询<input type="text" data-gx-rid placeholder="留空将停止跟进"></label>':''}<button data-ng="gx-resolve" data-id="${esc(t.id)}">确认核对结果</button></details>`:''}
 ${t.clip?`<a href="${backendBase()+esc(t.clip.url)}?download=1" download>下载原片 v${t.clip.version}</a>`:''}
 </article>`;
}

export function installGrok({api,imageMedia,render,save,reload,toast,scopeFor}){
 let connection=null,problem='',revision=0;
 const drafts=new Map(),taskSets=new Map(),errors=new Map(),pending=new Set();
 const keyOf=(plan,s)=>plan.id+'/'+s.id;
 const tasksFor=(plan,s)=>(taskSets.get(plan.id)||[]).filter(t=>t.settings.segmentId===s.id);
 function update(next){
  revision++;
  if(connection?.fingerprint!==next.fingerprint){
   for(const d of drafts.values()){delete d.quote;d.approved=false;}
   for(const group of batches.values()){group.approved=false;for(const row of group.rows){delete row.quote;row.checked=false;}group.note='密钥已更新，请更新预览。';}
  }
  connection=next;problem='';render();
 }
 const batches=new Map();
 installSettings(api,update);
 async function sync(plan){
  if(!local())return;
  const rev=revision;
  try{
   const [state,list]=await Promise.all([api(apiPath+'status'),api(apiPath+'tasks?planId='+plan.id)]);
   if(rev!==revision)return;
   taskSets.set(plan.id,list.tasks);
   update(state);
  }catch(e){problem=e.message;render();}
 }
 function service(scope,shot){
  const chosen=scope.owner.videoServices?.[shot.id];
  if(chosen)return chosen;
  return 'grok';
 }
 function draft(plan,shot){
  const key=keyOf(plan,shot),images=segmentImages(plan,shot);
  const models=connection.catalog.filter(m=>!connection.verified||connection.available.includes(m.id));
  if(!models.length)return {};
  if(!drafts.has(key))drafts.set(key,{model:models[0].id,mode:images.length>1&&models[0].maxRefs&&shot.duration<=models[0].refSeconds?'references':images.length?'first':'text',ratio:'9:16',resolution:'720p',voice:shot.text?'auto':'',imageIds:images.slice(0,models[0].maxRefs&&shot.duration<=models[0].refSeconds?models[0].maxRefs:1).map(i=>i.id)});
  const d=drafts.get(key),model=models.find(m=>m.id===d.model)||models[0];
  if(model.id!==d.model){d.model=model.id;delete d.quote;d.approved=false;}
  let limits=grokLimits(model,d,shot);
  if(!limits.modes.includes(d.mode)){d.mode=images.length?'first':'text';d.imageIds=images.slice(0,1).map(i=>i.id);}
  if(!limits.voices.includes(d.voice))d.voice='';
  limits=grokLimits(model,d,shot);
  if(!limits.sizes.includes(d.resolution))d.resolution='720p';
  return {d,models,model,limits,images};
 }
 function toolbar(scope,shot){
  const gx=service(scope,shot)==='grok';
  return `<div class="gx-switch" role="group" aria-label="生成服务">
   <button type="button" data-ng="service" data-id="grok" aria-pressed="${gx}">Grok</button>
   <button type="button" data-ng="service" data-id="jimeng" aria-pressed="${!gx}">即梦 CLI</button>
   ${gx?settingsButton:''}
  </div>`;
 }
 function panel(scope,shot){
  const {plan}=scope,key=keyOf(plan,shot),tasks=tasksFor(plan,shot),cards=tasks.map(taskCard).join('');
  if(!local())return '<p class="ng-warning">请在本机 127.0.0.1:3014 工作台使用 Grok。</p>';
  if(!connection||problem)return `<p class="ng-warning">${esc(problem||'正在读取 Grok 模型…')} ${settingsButton}</p>${cards}`;
  const {d,models,model,limits,images}=draft(plan,shot);
  if(!model)return `<p>请核对视频模型权限 ${settingsButton}</p>${cards}`;
  const [low,high]=limits.count,seconds=Math.ceil(shot.duration);
  const warning=seconds>limits.maxTime?'此模式最长 '+limits.maxTime+' 秒。请切换模型或模式。':
   d.imageIds.length<low||d.imageIds.length>high?'请按顺序勾选 '+(low===high?low:low+'–'+high)+' 张商品图。':'';
  const locked=tasks.some(busy)||pending.has(key)||!!warning||!scope.valid;
  const quote=d.quote;
  return `<div data-ng-key="grok-${shot.id}" class="gx-panel">
   <p class="gx-status">${connection.verified?'已验证 · '+models.length+' 款可用视频模型':'尚未验证密钥 · 现在可以本机预览，生成前需连接 xAI'}</p>
   <div class="ng-fields">
   ${field('model','视频模型',models.map(m=>m.id),d.model,Object.fromEntries(models.map(m=>[m.id,m.name])))}
   ${field('mode','生成方式',limits.modes,d.mode,modeNames)}
   ${field('ratio','画幅',connection.ratios,d.ratio)}
   ${field('resolution','清晰度',limits.sizes,d.resolution)}
   ${field('voice','声音',limits.voices,d.voice,voiceNames)}
   </div>
   ${d.mode!=='text'?`<p class="ng-hint">${d.mode==='references'?'最多 '+high+' 张，同一商品可多角度参考':d.mode==='frames'?'先选首帧，再选尾帧':'选择一张商品图作为起始画面'} · 仅显示当前镜头配图</p>
    <div class="ng-images">${images.map(i=>{const index=d.imageIds.indexOf(i.id);return `<label class="${index>=0?'gx-picked':''}"><img src="${esc(cachedProductImage(i.url)||i.url)}" alt="${esc(i.id)}商品图"><span><input type="checkbox" data-grok-image="${esc(i.id)}" ${index>=0?'checked':''}>${esc(i.id)} ${index<0?'':d.mode==='frames'?(index?'尾':'首'):d.mode==='references'?index+1:''}</span></label>`;}).join('')||'<p>尚无可用配图，可选择文生视频或回到脚本添加。</p>'}</div>`:''}
   <div class="gx-estimate"><b>本镜头约 ${dollars(seconds*model.cents)}</b> · ${seconds} 秒 × ${dollars(model.cents)} / 秒
    <small>${seconds!==shot.duration?'混剪裁到 '+shot.duration+' 秒。':''}${d.resolution==='1080p'&&model.id.endsWith('lite')?'Lite 为 720p 放大。':''}按基础费率估算，实际费用以 <a href="https://docs.grok.com/developers/pricing" target="_blank" rel="noreferrer">xAI 计费</a> 为准。</small>
   </div>
   ${warning?`<p class="ng-warning">${esc(warning)}</p>`:''}
   ${pending.has(key)?'<p role="status">正在处理当前镜头…</p>':quote?`<div class="gx-quote" data-ng-key="quote-${quote.signature}">
    <b>将发送给 Grok 的内容 · ${esc(shot.code)}</b>
    <p>${esc(model.name)} · ${esc(modeNames[d.mode])} · ${esc(d.imageIds.join(' → ')||'无图')} · ${esc(d.ratio)} · ${esc(d.resolution)} · 约 ${dollars(quote.estimateCents)}</p>
    <pre>${esc(quote.settings.prompt)}</pre>
    ${connection.verified?`<label class="ng-check"><input data-grok-approve type="checkbox" ${d.approved?'checked':''}>我确认上传上述内容和勾选的配图，并使用 xAI 账号按实际用量付费</label>
     <button type="button" class="gx-primary" data-ng="gx-submit" ${locked||!d.approved?'disabled':''}>确认生成本镜头</button>`:settingsButton}
   </div>`:`<button type="button" class="gx-primary" data-ng="gx-preview" ${locked?'disabled':''}>预览指令与费用</button><small>仅本机预览，不提交到 xAI</small>`}
   ${errors.get(key)?`<p class="ng-warning" role="alert">${esc(errors.get(key))}</p>`:''}
   ${cards}
  </div>`;
 }

 function batchPanel(scope){
  const {plan}=scope,group=batches.get(plan.id);
  if(!local())return '';
  if(!group)return `<button type="button" class="gx-primary" data-grok-web="canvas">Grok 视频方案</button><button type="button" data-grok-web="agent">Agent · 图文</button><button type="button" data-ng="gx-all" ${scope.valid?'':'disabled'}>Grok API · 分段预览</button>`;
  const ready=group.rows.filter(r=>r.quote&&r.checked&&!r.sent&&!tasksFor(plan,r.shot).some(busy));
  const total=ready.reduce((n,r)=>n+r.quote.estimateCents,0);
  return `<section class="gx-all" data-ng-key="gx-all-${plan.id}"><div class="gx-title"><b>Grok · 全稿分段</b>${settingsButton}</div>
  <p>${esc(group.note)} ${group.processing?'':'可在下方逐镜修改参数，再点「更新预览」。'}</p>
  <div class="gx-list">${group.rows.map(r=>{
   const t=tasksFor(plan,r.shot).find(busy);
   const label=t?statusNames[t.status]:r.sent?'已提交':r.message||'';
   const q=r.quote;
   return `<div class="gx-row" data-ng-key="gx-row-${r.shot.id}"><label><input type="checkbox" data-grok-row="${r.shot.id}" ${r.checked&&!r.sent&&!t?'checked':''} ${!q||t||r.sent||group.processing?'disabled':''}>${esc(r.shot.code)}</label>
    <button type="button" data-ng="focus" data-id="${r.shot.id}">${esc(r.shot.title)}</button>
    <span>${r.shot.duration} 秒</span>
    <small>${esc(label||(q?modeNames[q.settings.mode]+' · '+q.settings.imageIds.length+' 图 · '+voiceNames[q.settings.voice]:'等待准备'))}</small>
    <b>${q&&!r.sent&&!t?dollars(q.estimateCents):'—'}</b>
    ${q?`<details><summary>指令</summary><small>${esc(q.settings.model+' · '+q.settings.resolution+' · '+q.settings.ratio+' · '+q.settings.imageIds.join(' → '))}</small><pre>${esc(q.settings.prompt)}</pre></details>`:''}</div>`;
  }).join('')}</div>
  <p><b>已选 ${ready.length} / ${group.rows.length} 段 · 预计 ${dollars(total)}</b>　按基础费率估算，最终以 xAI 实际计费为准。</p>
  ${connection?.verified?`<label class="ng-check"><input type="checkbox" data-grok-batch-approve ${group.approved?'checked':''} ${group.processing||!ready.length?'disabled':''}>确认将以上勾选的镜头、商品图和口播发送给 xAI，按实际用量付费</label>
   <button type="button" class="gx-primary" data-ng="gx-send-all" ${scope.valid&&group.approved&&ready.length&&!group.processing?'':'disabled'}>生成所选 ${ready.length} 段</button>`:`<small>仅完成本机准备，验证密钥后更新预览即可生成。</small>`}
  <button type="button" data-ng="gx-all" ${group.processing||!scope.valid?'disabled':''}>更新预览</button>
  <button type="button" data-ng="gx-hide" ${group.processing?'disabled':''}>收起全稿</button>
  </section>`;
 }
 async function stage(scope){
  const {plan,owner}=scope;
  if(!scope.valid||batches.get(plan.id)?.processing)return;
  const rows=plan.segments.map(shot=>({shot,checked:false}));
  const group={rows,processing:true,note:'正在本机读取已审脚本和商品图…'};
  batches.set(plan.id,group);
  owner.videoServices=Object.fromEntries(plan.segments.map(s=>[s.id,'grok']));
  owner.mixKeepAudio??=true;owner.mixCaptions??=true;
  save();render();
  const files=new Map();
  try{
   await sync(plan);
   if(!connection||problem)throw Error(problem||'Grok 后台未就绪');
   for(const row of rows){
    const shot=row.shot;
    if(shot.versions.length||tasksFor(plan,shot).some(busy)){
     row.message='已有版本或任务，跳过';continue;
    }
    const {d,images}=draft(plan,shot);
    const {model,mode,ratio,resolution,voice,imageIds}=structuredClone(d);
    const settings={planId:plan.id,segmentId:shot.id,model,mode,ratio,resolution,voice,imageIds,mediaIds:[]};
    row.message='正在读取配图';render();
    const signature=JSON.stringify(d);
    try{
     for(const iid of imageIds){
      const image=images.find(img=>img.id===iid);
      if(!files.has(image.url))files.set(image.url,imageMedia(image));
      settings.mediaIds.push(await files.get(image.url));
     }
     const {quote}=await api(apiPath+'preview',{settings});
     if(signature!==JSON.stringify(d)||quote.providerFingerprint!==connection.fingerprint)throw Error('参数已变化，请更新预览');
     Object.assign(row,{quote,checked:true,token:crypto.randomUUID(),message:''});
    }catch(e){row.message=e.message;}
   }
   group.note=rows.some(r=>r.quote)?'已带入审核稿、镜头配图和口播。已有版本的镜头默认跳过。':'没有可自动提交的片段，请核对下方提示。';
  }catch(e){group.note=e.message;}
  finally{group.processing=false;render();}
 }
 async function sendGroup(scope,host){
  const {plan}=scope,group=batches.get(plan.id);
  if(!scope.valid||!group?.approved||group.processing||!host.querySelector('[data-grok-batch-approve]')?.checked)return;
  group.approved=false;group.processing=true;group.note='正在提交所选片段…';render();
  let sent=0;
  try{
   const rows=group.rows.filter(r=>r.quote&&r.checked&&!r.sent&&!tasksFor(plan,r.shot).some(busy));
   for(const r of rows){
    if(!host.isConnected||!scopeFor(host)?.valid||scopeFor(host).plan.id!==plan.id||!r.quote)throw Error('方案或设置已改变，已停止后续提交');
    const {settings,signature}=r.quote;
    const {task}=await api(apiPath+'tasks',{settings,signature,approved:true,idempotencyKey:r.token});
    r.sent=true;r.checked=false;sent++;revision++;
    taskSets.set(plan.id,[task,...(taskSets.get(plan.id)||[]).filter(t=>t.id!==task.id)]);
    if(['unknown','failed'].includes(task.status))throw Error(task.message);
   }
   group.note=`已登记 ${sent} 段，后台逐段查询，完成后自动进入审片。`;
  }catch(e){group.note=`本次已登记 ${sent} 段。${e.message} 请先核对任务，再处理剩余片段。`;}
  finally{group.processing=false;render();await reload();}
 }
 function change(scope,shot,el){
  const group=batches.get(scope.plan.id);
  if(group&&el.dataset.grokRow){group.rows.find(r=>r.shot.id===el.dataset.grokRow).checked=el.checked;group.approved=false;render();return;}
  if(group&&el.hasAttribute('data-grok-batch-approve')){group.approved=el.checked;render();return;}
  if(!el.matches('[data-grok-field],[data-grok-image],[data-grok-approve]'))return;
  const {d,images}=draft(scope.plan,shot);
  if(el.hasAttribute('data-grok-approve')){d.approved=el.checked;render();return;}
  if(group){const row=group.rows.find(r=>r.shot.id===shot.id);group.approved=false;delete row.quote;row.checked=false;row.message='设置有改动，请更新预览';}
  delete d.quote;d.approved=false;errors.delete(keyOf(scope.plan,shot));
  if(el.dataset.grokField){
   d[el.dataset.grokField]=el.value;
   if(el.dataset.grokField==='mode')d.imageIds=d.mode==='text'?[]:images.slice(0,d.mode==='frames'?2:d.mode==='references'?Math.min(3,draft(scope.plan,shot).model.maxRefs):1).map(i=>i.id);
  }else{
   const id=el.dataset.grokImage;
   d.imageIds=d.imageIds.filter(i=>i!==id);
   if(el.checked)d.imageIds=d.mode==='first'?[id]:[...d.imageIds,id];
  }
  render();
 }
 async function act(action,id,scope,shot,host,button){
  const {plan,owner}=scope,key=keyOf(plan,shot);
  if(action==='gx-all')return stage(scope);
  if(action==='gx-hide'){batches.delete(plan.id);render();return;}
  if(action==='gx-send-all')return sendGroup(scope,host);
  if(action==='service'){
   if(id==='jimeng')batches.delete(plan.id);
   owner.videoServices||={};owner.videoServices[shot.id]=id;
   const d=drafts.get(key);if(d)d.approved=false;
   save();render();if(id==='grok')await sync(plan);return;
  }
  if(pending.has(key))return;
  pending.add(key);errors.delete(key);
  try{
   if(action==='gx-refresh'||action==='gx-resolve'){
    if(!tasksFor(plan,shot).some(t=>t.id===id))throw Error('任务不属于当前镜头');
    const requestId=button.closest('article')?.querySelector('[data-gx-rid]')?.value.trim()||'';
    if(action==='gx-resolve'&&!confirm(requestId?'确认已核对这是同一镜头的 xAI 任务号？':'已核对计费并停止本机跟进？这不会取消远端任务。'))return;
    await api(apiPath+'tasks/'+id+'/'+action.slice(3),{checked:true,requestId});
    await sync(plan);await reload();return;
   }
   if(!scope.valid||service(scope,shot)!=='grok')throw Error(scope.issue||'镜头已更换，请重新选择');
   const {d,images}=draft(plan,shot);
   if(action==='gx-preview'){
    const {model,mode,ratio,resolution,voice,imageIds}=structuredClone(d);
    const settings={planId:plan.id,segmentId:shot.id,model,mode,ratio,resolution,voice,imageIds,mediaIds:[]};
    const prior=JSON.stringify(d);render();
    for(const iid of imageIds)settings.mediaIds.push(await imageMedia(images.find(img=>img.id===iid)));
    const {quote}=await api(apiPath+'preview',{settings});
    const current=scopeFor(host);
    if(!host.isConnected||!current?.valid||current.plan.id!==plan.id||JSON.stringify(d)!==prior||quote.providerFingerprint!==connection.fingerprint)throw Error('镜头或设置已变化，请重新预览');
    d.quote=quote;d.approved=false;d.token=crypto.randomUUID();
   }else if(action==='gx-submit'){
    if(!connection.verified||!d.quote||!d.approved||!host.querySelector('[data-grok-approve]')?.checked)throw Error('请核对当前预览与计费');
    const {settings,signature}=d.quote;
    d.approved=false;render();
    const {task}=await api(apiPath+'tasks',{settings,signature,approved:true,idempotencyKey:d.token});
    delete d.quote;revision++;
    taskSets.set(plan.id,[task,...(taskSets.get(plan.id)||[]).filter(t=>t.id!==task.id)]);
    toast('Grok 任务已保存，可离开页面。请保持本机工作台后台运行。');
    await reload();
   }
  }catch(e){errors.set(key,e.message);toast(e.message);}
  finally{pending.delete(key);render();}
 }
 return {sync,service,toolbar,panel,act,change,tasksFor,busy,batchPanel,stage};
}
