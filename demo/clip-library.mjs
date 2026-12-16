import {backendBase} from './backend-base.mjs';
import {mountProjectPrompt} from './grok-project-prompt.mjs';
import {copyText} from './clipboard.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roles={H:'钩子',S:'卖点',C:'收尾',F:'成片'};
const round=n=>Math.round(n*1000)/1000;
const mediaUrl=path=>backendBase()+path;
export function timelineInfo(rows,items){
 const clips=rows.map(r=>items.find(c=>c.id===r.clipId));
 const total=round(rows.reduce((n,r)=>n+r.duration,0));
 const order=clips.map(c=>c?.role).join('');
 const invalid=rows.some((r,i)=>!clips[i]?.reviewed||r.in<0||r.duration<.1||r.in+r.duration>clips[i].metadata.duration+.04||!Number.isFinite(r.in+r.duration));
 const error=invalid?'请检查审片状态和裁剪范围':rows.length>20?'一次最多选择 20 段':!/^H*S+C*$/.test(order)?'请至少选择一个卖点，钩子与收尾可选并按顺序排列':total<30?'还需至少 '+round(30-total)+' 秒':total>50?'请再裁掉 '+round(total-50)+' 秒':'';
 return {total,error};
}
export function installClipLibrary({api,getState}){
 const dialog=document.createElement('dialog');
 dialog.className='grok-dialog cl-dialog';
 dialog.setAttribute('aria-label','本地视频库');
 dialog.innerHTML=`<div class="gx-title"><h2>视频库</h2><div class="gx-buttons cl-tabs"><button data-cl-tab="clips">原片</button><button data-cl-tab="mixes">成片</button><button data-cl-tab="packages">方案文件夹</button></div><button type="button" data-cl="close" aria-label="关闭视频库">×</button></div>
 <div class="cl-location"><span class="cl-path"></span><button data-cl-copy hidden>复制文件夹路径</button></div>
 <div class="cl-exports" hidden></div>
 <div class="cl-editor">
 <div class="cl-controls"><select aria-label="选择商品" data-cl-products></select><select aria-label="按类型筛选" data-cl-filter><option value="">全部片段</option><option value="H">钩子</option><option value="S">卖点</option><option value="C">收尾</option></select><input type="search" data-cl-search placeholder="搜索卖点、口播或标题"><button data-cl="reload">刷新</button><button data-cl="import">导入 MP4</button></div>
 <form hidden data-cl-form class="cl-form">
 <label class="cl-scheme" hidden>按本地方案回填<select name="planName" aria-label="回填方案"></select></label>
 <label class="cl-scheme" hidden>片段编号<select name="take" aria-label="回填片段"></select></label>
 <label>ASIN / SKU<input name="sku" maxlength="100" required></label><label>站点<input name="site" maxlength="12" required></label>
 <label>分类<select name="role"><option value="S">卖点</option><option value="H">钩子</option><option value="C">收尾</option><option value="F">成片 · 外部混剪</option></select></label>
 <label>片段名称 / 卖点<input name="title" required maxlength="120" placeholder="例如 可拆卸扶手"></label>
 <label>原片口播 / 字幕<input name="text" maxlength="3000" placeholder="可留空"></label>
 <label>选择片段或成片 MP4<input type="file" name="file" accept="video/mp4" required></label>
 <label><input type="checkbox" name="owned" required>已获使用权，商品归属准确</label><button class="gx-primary">上传并入库</button>
 </form>
 <div class="cl-sources" hidden><b>已关联的即梦画布</b><select aria-label="选择即梦画布" data-cl-project></select><button type="button" data-cl="pull">取回即梦原片</button><small>只下载已完成的分镜，不消耗生成积分</small></div><div class="cl-body"><section class="cl-items"></section>
 <section class="cl-cut"><div class="gx-title"><b>新剪辑</b><button data-cl="reset">清空选择</button></div><div class="cl-sequence"></div>
 <div class="cl-bar"><strong data-cl-total></strong><small data-cl-hint></small></div>
 <p><label><input type="checkbox" data-cl-sound checked>保留原声</label>　<label><input type="checkbox" data-cl-captions checked>烧录字幕</label></p>
 <small>只编辑字幕会保留原片口播。保留原声时请核对语言、语气和切点。</small>
 <label class="cl-confirm"><input type="checkbox" data-cl-ok>已核对同款商品、片段顺序、画面和声音</label>
 <button data-cl="mix" class="gx-primary" disabled>合成新视频 · 本机剪辑</button>
 <div data-cl-result></div></section></div></div><div role="status" class="cl-notice"></div>`;
 document.body.append(dialog);
 const q=sel=>dialog.querySelector(sel),form=q('form'),message=t=>q('.cl-notice').textContent=t;
 const products=q('[data-cl-products]'),selected=()=>items.filter(c=>c.productKey===products.value);
 let items=[],projects=[],rows=[],tracking='',timer,locked=false,loading=false;
 let tab='clips',mixes=[],packages=[],folder='',local=false;
 const stamp=t=>new Date(t*1000).toLocaleString('zh-CN',{hour12:false});
 const fullPath=path=>folder+(folder.includes('\\')?'\\':'/')+path;
 const copyPath=(path,label='复制文件路径')=>`<button type="button" data-cl-copy="${esc(path)}">${label}</button>`;
 function locationInfo(c){
  if(c.archiveWarning)return `<p class="cl-warning">${esc(c.archiveWarning)}</p>`;
  if(!c.relativePath)return '';
  const path=fullPath(c.relativePath);
  return `<details class="cl-file"><summary>保存位置</summary><span>${esc(path)}</span>${local?copyPath(path):''}</details>`;
 }
 function displayTab(next){
  if(tab!==next){dialog.querySelectorAll('video').forEach(v=>v.pause());message('');}
  tab=next;
  q('.cl-editor').hidden=tab!=='clips';
  const output=q('.cl-exports');
  output.hidden=tab==='clips';
  const labels={clips:'原片',mixes:'成片',packages:'方案文件夹'};
  const data={clips:items,mixes,packages};
  for(const button of dialog.querySelectorAll('[data-cl-tab]')){
   const key=button.dataset.clTab;
   button.textContent=labels[key]+' · '+data[key].length;
   button.setAttribute('aria-pressed',String(key===tab));
  }
  if(output.hidden){output.replaceChildren();return;}
  const isPlan=tab==='packages';
  const toolbar=`<div class="gx-title"><span>${isPlan?'已导入 Grok 项目？选择制作范围，复制对应方案的指令，粘贴到项目对话框。':'按完成时间排列，原片会独立保留。'}</span><div class="gx-buttons">${!isPlan?'<button type="button" class="gx-primary" data-cl="import-final">导入成片 MP4</button>':''}${isPlan&&local?'<button type="button" class="gx-primary" data-grok-web="canvas">新建视频方案</button>':''}<button data-cl="reload">刷新</button></div></div>`;
  const cards=isPlan?packages.map(p=>`<article class="cl-package"><b>${p.takeCount?p.takeCount+" 段":"方案"}</b><div><strong>${esc(p.fileName)}</strong><small>${stamp(p.created)}　·　${p.fileCount} 个文件　·　${Math.max(1,Math.round(p.size/1024))} KB</small><span>${esc(p.savedPath)}</span></div><div class="gx-buttons">${p.refill?.takes?.length?'<button data-cl="refill" class="gx-primary" data-name="'+esc(p.fileName)+'">按方案回填</button>':''}<button data-cl="open-folder" data-name="${esc(p.fileName)}">打开文件夹</button>${copyPath(p.savedPath,"复制路径")}</div></article>`):
   mixes.map(m=>`<article class="cl-item"><div class="cl-preview">${m.unavailable?'预览不可用':`<video preload="metadata" controls src="${mediaUrl(m.url)}"></video>`}</div>
    <div><b>${esc(JSON.parse(m.productKey).join(' · '))}　${esc(m.duration)} 秒</b><p>${stamp(m.created)}　·　${m.imported?'回填成片 · '+esc(m.title):m.count+' 段'}</p>
     ${m.unavailable?'':`<a href="${mediaUrl(m.url)}?download=1" download>下载 MP4</a>${m.subtitleUrl?`<a href="${mediaUrl(m.subtitleUrl)}?download=1" download>下载 SRT</a>`:''}`}${locationInfo(m)}</div></article>`);
  output.innerHTML=toolbar+(cards.join('')||`<div class="cl-empty">${isPlan?(local?'保存视频方案后，文件夹会在这里列出。':'请到工作台服务电脑上查看本地方案。'):'还没有成片。可在原片中导入 MP4 并选择「成片 · 外部混剪」，或勾选已审片段重新合成。'}</div>`);
  if(isPlan)output.querySelectorAll('.cl-package').forEach((host,i)=>mountProjectPrompt(host,packages[i]));
 }
 const jobKey=()=> 'local-cut-v1:'+products.value;
 const find=id=>items.find(c=>c.id===id);
 function invalidate(){
  q('[data-cl-ok]').checked=false;totals();
 }
 function totals(){
  const info=timelineInfo(rows,selected());
  q('[data-cl-total]').textContent=rows.length+' 段 · '+info.total+' 秒';
  q('[data-cl-hint]').textContent=info.error||'已符合 30–50 秒';
  q('[data-cl="mix"]').disabled=!!info.error||!q('[data-cl-ok]').checked||!!tracking||locked;
  try{localStorage.setItem(jobKey()+':rows',JSON.stringify(rows));}catch{}
 }
 function list(){
  const role=q('[data-cl-filter]').value,filter=q('[data-cl-search]').value.trim().toLowerCase();
  const shown=selected().filter(c=>(!role||c.role===role)&&[c.title,c.code,c.text,...c.facts.map(f=>f.text)].join(' ').toLowerCase().includes(filter));
  q('.cl-items').innerHTML=shown.map(c=>`<article class="cl-item" data-clip-id="${c.id}"><div class="cl-preview"><video preload="metadata" controls src="${mediaUrl(c.url)}"></video></div>
   <div><small>${roles[c.role]} · ${esc(c.code)} · v${c.version} · ${c.metadata.duration} 秒 · ${esc(c.language||'语言未标注')}</small>
   <label><input type="checkbox" data-cl-select="${c.id}" ${rows.some(r=>r.clipId===c.id)?'checked':''} ${c.reviewed&&!c.unavailable?'':'disabled'}>${esc(c.title)}</label>
   <p>${esc(c.text||'无预设字幕')}</p>
   ${c.source?.provider==='grok-web'?`<details><summary>Grok · ${esc(c.source.take)} · 计划 ${esc(c.source.sourceDuration)} 秒</summary><p>${esc(c.source.plan)}<br>${esc(c.source.shot)} / ${esc(c.source.image)} · ${esc(c.source.factIds?.join(' / ')||roles[c.role])}</p></details>`:''}
   ${c.source?.provider==='jimeng'?`<details><summary>即梦原片 · 原计划 ${c.source.sourceDuration} 秒</summary><p>${esc(c.source.sourceText)}</p>${c.text?'':'实际时长与计划不同，请按原片重新校准字幕。'}</details>`:''}
   ${c.facts.length?`<details><summary>查看 ${c.facts.length} 项卖点依据</summary>${c.facts.map(f=>`<p>${esc(f.text)}</p>`).join('')}</details>`:''}
   ${c.unavailable?'<small>原文件缺失</small>':c.reviewed?'<small>已审片</small>':'<button data-cl="review">确认已审片</button>'}
   ${c.unavailable?'':`<a href="${mediaUrl(c.url)}?download=1" download>下载 MP4</a>${locationInfo(c)}`}</div></article>`).join('')||
   `<div class="cl-empty"><b>${selected().length?'没有匹配的片段':'尚无可用片段'}</b><p>${selected().length?'调整分类或搜索词。':'在画布按片段生成，或点上方「导入 MP4」。审片后就能勾选复用。'}</p></div>`;
 }
 function sequence(){
  q('.cl-sequence').innerHTML=rows.map((r,i)=>{
   const c=find(r.clipId);
   return `<article data-index="${i}"><div class="gx-title"><b>${i+1} · ${roles[c.role]}　${esc(c.title)}</b><div><button data-cl="up" ${i?'':'disabled'}>↑</button><button data-cl="down" ${i<rows.length-1?'':'disabled'}>↓</button><button data-cl="remove">移除</button></div></div>
    <label>起点 <input type="number" min="0" step=".1" data-trim="in" value="${r.in}"></label>
    <label>时长 <input type="number" min=".1" step=".1" data-trim="duration" value="${r.duration}"></label><small> / ${c.metadata.duration} 秒</small>
    <textarea aria-label="片段字幕" data-trim="text" rows="2" placeholder="本次剪辑的字幕">${esc(r.text)}</textarea></article>`;
  }).join('')||'<p>勾选已审片的钩子、卖点和收尾，再调整顺序和时长。每次剪辑会另存成片，保留原片。</p>';
  invalidate();
 }
 const fields=form.elements;
 const refillPlan=()=>packages.find(p=>p.fileName===fields.planName.value)?.refill;
 function chooseTake(){
  const plan=refillPlan(),take=plan?.takes.find(t=>t.id===fields.take.value);
  fields.owned.checked=false;
  if(!plan)return;
  fields.sku.value=plan.sku;fields.site.value=plan.site;
  fields.role.value=take?.kind||'S';
  fields.title.value=take?(take.id+' '+take.title).slice(0,120):'';
  fields.text.value=take?.text||'';
 }
 function choosePlan(){
  const plan=refillPlan();
  fields.take.closest('label').hidden=!plan;
  fields.take.required=!!plan;
  fields.take.innerHTML='<option value="">选择编号或上传 G01.mp4 等自动识别</option>'+(plan?.takes||[]).map(t=>`<option value="${esc(t.id)}">${esc(t.id)} · ${roles[t.kind]} · ${t.duration} 秒 · ${esc(t.title)}</option>`).join('');
  fields.sku.readOnly=fields.site.readOnly=fields.role.disabled=!!plan;
  fields.file.value='';fields.owned.checked=false;fields.title.value=fields.text.value='';
  if(plan)chooseTake();
  else [fields.sku.value,fields.site.value]=JSON.parse(products.value||'["",""]');
 }
 function startImport(name='',role='S'){
  const list=packages.filter(p=>p.refill?.takes?.length);
  form.reset();
  fields.planName.closest('label').hidden=!list.length;
  fields.planName.innerHTML='<option value="">手动填写商品与分类</option>'+list.map(p=>`<option value="${esc(p.fileName)}">${esc(p.fileName)}</option>`).join('');
  fields.planName.value=name;choosePlan();
  if(!name)fields.role.value=role;
  form.hidden=false;form.scrollTop=0;
  q('[data-cl=import]').textContent='收起导入';
 }
 function switchProduct(){
  form.hidden=true;q('[data-cl=import]').textContent='导入 MP4';
  clearTimeout(timer);tracking='';
  q('[data-cl-result]').replaceChildren();
  const related=projects.filter(j=>!products.value||j.productKey===products.value);
  q('.cl-sources').hidden=!related.length;
  q('[data-cl-project]').innerHTML=related.map(j=>`<option value="${j.id}" ${j.productKey===products.value?'selected':''}>${esc(JSON.parse(j.productKey).join(' · '))} · ${new Date(j.created*1000).toLocaleDateString('zh-CN')} · ${esc(j.projectId.slice(0,8))}</option>`).join('');
  const [sku,site]=JSON.parse(products.value||'["",""]');
  form.elements.sku.value=sku;form.elements.site.value=site;
  try{rows=JSON.parse(localStorage.getItem(jobKey()+':rows')||'[]').filter(r=>selected().some(c=>c.id===r.clipId&&c.reviewed&&!c.unavailable));}catch{rows=[];}
  list();sequence();
  const prior=localStorage.getItem(jobKey());
  if(prior)watch(prior);
 }
 async function load(target){
  if(loading)return;loading=true;
  try{
   message('正在同步本地视频库…');
   const product=getState()?.product||{},code=product.asin||product.sku,site=product.market||product.ourPick?.site;
   const current=code&&site?JSON.stringify([code,site]):'';
   const data=await api('/api/clip-library');
   items=data.items.filter(c=>c.role!=='F');mixes=data.mixes||[];packages=data.packages||[];folder=data.folder;local=!!data.local;
   projects=(await api('/api/clip-library/dreamina').catch(()=>({projects:[]}))).projects||[];
   const keys=[...new Set([current,...items.map(c=>c.productKey),...mixes.map(c=>c.productKey)].filter(Boolean))];
   const key=target&&keys.includes(target)?target:current||items[0]?.productKey||keys[0];
   products.innerHTML=keys.map(k=>`<option value="${esc(k)}">${esc(JSON.parse(k).join(' · '))}　${items.filter(c=>c.productKey===k).length} 段</option>`).join('')||'<option value="">暂无片段</option>';
   if(keys.includes(key))products.value=key;
   q('.cl-path').textContent='保存位置　'+folder;
   const copy=q('.cl-location button');copy.hidden=!local;copy.dataset.clCopy=folder;
   switchProduct();displayTab(tab);message('');
  }catch(e){message(e.message);}
  finally{loading=false;}
 }
 async function watch(id){
  if(!dialog.open)return;
  tracking=id;totals();const key=products.value;
  try{
   const {job}=await api('/api/jobs/'+id);
   if(key!==products.value||tracking!==id)return;
   if(job.status==='done'){
    const r=job.result;
    q('[data-cl-result]').innerHTML=`<h3>上次成片 · ${r.duration} 秒</h3><video controls preload="metadata" src="${mediaUrl(r.videoUrl)}"></video>
     <a href="${mediaUrl(r.videoUrl)}?download=1" download>下载 MP4</a><a href="${mediaUrl(r.subtitleUrl)}?download=1" download>下载 SRT</a><a href="${mediaUrl(r.manifestUrl)}?download=1" download>剪辑清单</a><p>${esc(r.archiveWarning||r.archive||'')}</p>`;
    tracking='';
    if(!mixes.some(m=>m.id===id)){
     const data=await api('/api/clip-library');
     mixes=data.mixes||[];displayTab(tab);
    }
   }else if(['queued','running'].includes(job.status)){
    q('[data-cl-result]').textContent='正在本机合成… '+(job.partial?.message||'');
    timer=setTimeout(()=>watch(id),1800);
   }else{tracking='';message(job.error||'任务未完成');}
  }catch(e){tracking='';message(e.message);}
  totals();
 }
 dialog.addEventListener('input',e=>{
  const t=e.target;
  if(t.matches('[data-cl-search]'))list();
  if(t.dataset.trim){rows[Number(t.closest('article').dataset.index)][t.dataset.trim]=t.dataset.trim==='text'?t.value:t.valueAsNumber;invalidate();}
 });
 dialog.addEventListener('change',e=>{
  const el=e.target,id=el.dataset.clSelect;
  if(el===fields.planName){choosePlan();return;}
  if(el===fields.take){chooseTake();return;}
  if(el===form.elements.file&&el.files?.[0]){
   fields.owned.checked=false;
   if(refillPlan()){
    const code=el.files[0].name.match(/(?:^|[_ -])(G\d{2})(?=[. (_-])/i)?.[1].toUpperCase();
    if(code){fields.take.value=code;chooseTake();}
    message(fields.take.value?'请核对方案、片段编号与原声。计划口播可修改或清空。':'请选择对应的 G 编号，再核对原片。');
    return;
   }
   const name=el.files[0].name.replace(/\.mp4$/i,'');
   if(!form.elements.title.value||form.elements.title.value===form.dataset.suggested){
    form.elements.title.value=name.slice(0,120);
    form.dataset.suggested=form.elements.title.value;
   }
   if(/(?:^|[_ -])(成片|final)(?:$|[_ -])/i.test(name))form.elements.role.value='F';
  }
  if(id){
   const c=find(id);
   if(el.checked){rows.push({clipId:id,duration:Math.min(c.duration,c.metadata.duration),in:0,text:c.text});rows.sort((a,b)=>'HSC'.indexOf(find(a.clipId).role)-'HSC'.indexOf(find(b.clipId).role));}
   else rows=rows.filter(r=>r.clipId!==id);
   sequence();
  }else if(el===products)switchProduct();
  else if(el.matches('[data-cl-filter]'))list();
  else if(el.matches('[data-cl-ok]'))totals();
  else if(el.matches('[data-cl-captions],[data-cl-sound]'))invalidate();
 });
 form.onsubmit=async e=>{
  e.preventDefault();if(locked)return;
  const data=new FormData(form),file=data.get('file');
  if(!file||file.size>200*1024*1024||!file.name.toLowerCase().endsWith('.mp4'))return message('请选择 200 MB 以内的 MP4');
  const role=fields.role.value;
  const planName=fields.planName.value;
  const importedTake=fields.take.value;
  locked=true;message('正在导入本机视频…');
  try{
   const response=await fetch(mediaUrl('/api/media'),{method:'POST',headers:{'Content-Type':'video/mp4','X-File-Name':encodeURIComponent(file.name)},body:file});
   const uploaded=await response.json();if(!uploaded.ok)throw Error(uploaded.error);
   const {clip}=await api('/api/clip-library',{sku:data.get('sku'),site:data.get('site'),title:data.get('title'),role,planName:data.get('planName'),take:data.get('take'),text:data.get('text'),owned:data.has('owned'),mediaId:uploaded.media.id});
   form.reset();form.hidden=true;await load(clip.productKey);if(clip.role==='F')displayTab('mixes');
   const remaining=packages.find(p=>p.fileName===planName)?.refill?.takes.filter(t=>t.id!==importedTake&&!items.some(c=>c.source?.plan===planName&&c.source?.take===t.id&&!c.unavailable));
   if(planName&&remaining?.length){
    startImport(planName);
    message(clip.archiveWarning||'本段已入库。此方案还差 '+remaining.map(t=>t.id).join('、')+'，可继续选文件，或点「收起导入」审片。');
   }else message(clip.archiveWarning||'已保存到 '+fullPath(clip.relativePath));
  }catch(err){message(err.message);}
  finally{locked=false;totals();}
 };
 dialog.addEventListener('click',async e=>{
  const copy=e.target.closest('[data-cl-copy]');
  if(copy){message((await copyText(copy.dataset.clCopy))==='copied'?'已复制路径。':'请按 Ctrl+C 复制选中的路径。');return;}
  const next=e.target.closest('[data-cl-tab]');
  if(next){displayTab(next.dataset.clTab);return;}
  const btn=e.target.closest('[data-cl]');if(!btn)return;
  const action=btn.dataset.cl;
  if(action==='close'){dialog.close();return;}
  if(locked)return;
  try{
   if(action==='open-folder'){
    await api('/api/grok/web/open-folder',{name:btn.dataset.name});
    message('已请求打开方案文件夹。');return;
   }
   if(action==='pull'){
    locked=true;btn.disabled=true;message('正在读取即梦结果，下载并校验 MP4…');
    try{
     const jobId=q('[data-cl-project]').value;
     const r=await fetch(mediaUrl('/api/clip-library/dreamina'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jobId}),signal:AbortSignal.timeout(300000)});
     const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'读取即梦失败');
     await load(projects.find(j=>j.id===jobId)?.productKey);
     message('已同步 '+data.clips.length+' 段，'+data.waiting+' 段暂无结果。相同原片只入库一次。');
    }finally{btn.disabled=false;}
    return;
   }
   if(action==='reload')return load(products.value);
   if(action==='refill'){displayTab('clips');startImport(btn.dataset.name);return;}
   if(action==='import-final'){displayTab('clips');startImport('','F');return;}
   if(action==='import'){if(form.hidden)startImport();else{form.hidden=true;btn.textContent='导入 MP4';message('');}return;}
   if(action==='review'){
    const id=btn.closest('article').dataset.clipId;
    if(!confirm('已播放并核对商品、画面、文案和声音，允许此版本用于重剪？'))return;
    await api('/api/clips/'+id+'/review',{reviewed:true,note:'视频库人工确认商品、画面、文案和声音。'});
    return load(products.value);
   }
   if(action==='mix'){
    if(tracking||!q('[data-cl-ok]').checked||timelineInfo(rows,selected()).error)return;
    locked=true;products.disabled=true;totals();message('');
    const payload={libraryMix:true,confirmed:true,productKey:products.value,rows,captions:q('[data-cl-captions]').checked,keepAudio:q('[data-cl-sound]').checked};
    const {job}=await api('/api/jobs',{kind:'mix',payload,idempotencyKey:crypto.randomUUID()});
    localStorage.setItem(jobKey(),job.id);invalidate();await watch(job.id);return;
   }
   if(action==='reset')rows=[];
   else{
    const i=Number(btn.closest('article').dataset.index);
    const [r]=rows.splice(i,1);
    if(action!=='remove')rows.splice(i+(action==='up'?-1:1),0,r);
   }
   sequence();list();
  }catch(err){message(err.message);}
  finally{locked=false;products.disabled=false;totals();}
 });
 dialog.onclose=()=>{clearTimeout(timer);tracking='';dialog.querySelectorAll('video').forEach(v=>v.pause());};
 function open(target){if(!dialog.open)dialog.showModal();displayTab(['packages','mixes'].includes(target)?target:'clips');load();}
 function mount(){
  const host=document.querySelector('[data-video-library-host]');
  if(host){
   const entering=!dialog.classList.contains('cl-embedded');
   if(entering&&dialog.open)dialog.close();
   dialog.classList.add('cl-embedded');
   if(dialog.parentElement!==host)host.append(dialog);
   if(!dialog.open)dialog.show();
   if(entering)load();
  }else if(dialog.classList.contains('cl-embedded')){
   dialog.close();dialog.classList.remove('cl-embedded');document.body.append(dialog);
  }
 }
 document.addEventListener('studio-view-mounted',mount);
 document.addEventListener('video-package-saved',async()=>{
  if(!dialog.open)return;
  try{packages=(await api('/api/clip-library')).packages||[];displayTab(tab);}
  catch{message('方案已保存，刷新视频库可查看最新文件。');}
 });
 mount();
 document.addEventListener('click',e=>{const control=e.target.closest('[data-clip-library]');if(control)open(control.dataset.clipLibrary);});
 if(window.top===window){
  const initial=new URLSearchParams(location.search).get('clips');
  if(initial==='1'||initial==='packages')open(initial);
 }
}
