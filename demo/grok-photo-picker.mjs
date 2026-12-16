import {copyText} from './clipboard.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function imagePrompt(t,selection,source,voice){
 return [`${t.duration} 秒，9:16 竖屏。首帧使用 ${selection.first}。只在原图内裁切、平移、缩放，保持商品和背景原状。`,
  '画面 '+selection.visual,'风格 '+(source.style||'自然光，平稳运镜'),
  voice&&t.text?'口播只读「'+t.text+'」':'保留自然环境声，不生成旁白或音乐。',
  '不生成画内文字、标注、字幕或水印，不新增人物、部件或道具。'].join('\n');
}
export function photoTask(source,takes,parts,choices,images){
 const [sku,site]=JSON.parse(source.productKey);
 const tasks=takes.map((t,i)=>{
  const row=parts.find(r=>r.id===t.sourceId);
  if(!row||!choices[i].options.length)throw Error('请至少为 '+t.id+' 选择一张图。');
  return {id:t.id,duration:t.duration,title:row.title,text:t.text,
   facts:source.facts.filter(f=>row.factIds.includes(f.id)&&f.verified!==false).map(f=>f.id+' '+f.text).join(' / '),
   intent:String(row.visual||'').replace(/IMG\d+/gi,'候选商品图'),...choices[i]};
 });
 return {sku,site,images,style:source.style||'',goal:source.goal||'',takes:tasks};
}
export function openPhotoPicker({source,takes,photos,parts,photoUrl,api,imageMedia,apply}){
 const box=document.createElement('dialog');box.id='grok-photo-picker';box.setAttribute('aria-label','Grok 看图选首帧');
 const q=s=>box.querySelector(s),all=s=>Array.from(box.querySelectorAll(s));
 const row=t=>parts.find(r=>r.id===t.sourceId);
 box.innerHTML=`<header><div><b>Grok 看图选首帧</b><small>${esc(JSON.parse(source.productKey).join(' · '))}　${photos.length} 张图 · ${takes.length} 段</small></div><button data-p="close">关闭</button></header>
 <main><p>每段默认可从本次勾选的商品图中选择。取消不合适的图，或锁定已确认的首帧。只做选图和取景建议。</p>
 <div class="gp-grid"><table><thead><tr><th>分段与卖点</th>${photos.map(img=>`<th><img src="${esc(photoUrl(img))}" alt="${esc(img.id)}"><label><input type="checkbox" data-col="${esc(img.id)}" checked>${esc(img.id)}</label></th>`).join('')}<th>锁定原图</th></tr></thead>
 <tbody>${takes.map((t,i)=>`<tr><th>${esc(t.id)} · ${esc(row(t).title)}<small>${esc(row(t).factIds.join(' / '))}　${t.duration} 秒</small></th>${photos.map(img=>`<td><input type="checkbox" data-cell="${i}" value="${img.id}" aria-label="${t.id} ${img.id}" checked></td>`).join('')}<td><label><input type="checkbox" data-lock="${i}">${t.first}</label></td></tr>`).join('')}</tbody></table></div>
 <div class="gp-actions"><button data-p="local">保存选图任务到本地</button><button data-p="start" class="gp-main">发送编号图和分镜给 Grok 选图</button></div>
 <p>自动选图会使用 Grok 网页会员额度。手动方式只保存编号图与任务文字，上传给 Grok 后把回复粘贴到下方。</p>
 <div data-prepared hidden><strong data-path></strong><div class="gp-actions"><button data-p="folder">打开文件夹</button><button data-p="copy">复制选图任务</button></div>
 <textarea rows="3" placeholder="粘贴本次选图 JSON" aria-label="选图回复"></textarea><button data-p="check">检查选图回复</button></div>
 <div data-results></div></main>
 <footer><span role="status"></span><button class="gp-main" data-p="apply" disabled>确认选图并更新分段指令</button></footer>`;
 document.body.append(box);
 let packet,version=0,checked=null,busy=false,timer;
 const notice=v=>q('[role=status]').textContent=v;
 const clear=()=>{
  ++version;clearTimeout(timer);checked=null;packet=null;
  q('[data-prepared]').hidden=true;q('[data-results]').replaceChildren();
  q('[data-p=apply]').disabled=true;q('textarea').value='';notice('候选已变更，请重新准备任务。');
 };
 box.onchange=ev=>{
  const el=ev.target;
  if(el.matches('textarea'))return;
  if(el.dataset.col)for(const cell of all('[data-cell]'))if(cell.value===el.dataset.col)cell.checked=el.checked;
  for(const col of all('[data-col]')){
   const n=all('[data-cell]:checked').filter(cell=>cell.value===col.dataset.col).length;
   col.indeterminate=n>0&&n<takes.length;col.checked=n===takes.length;
  }
  clear();
 };
 function preview(rows){
  if(!Array.isArray(rows)||rows.length!==takes.length||rows.some((a,i)=>a.id!==takes[i].id||!photos.some(p=>p.id===a.first)))throw Error('选图结果与方案不符。');
  checked=rows;
  q('[data-results]').innerHTML=rows.map((r,i)=>`<article><img src="${esc(photoUrl(photos.find(p=>p.id===r.first)))}" alt="${r.first}"><div><b>${r.id}　${takes[i].first} → ${r.first}　${r.refs.length?'辅助 '+esc(r.refs.join(' / ')):''}</b><p>${esc(r.reason)}</p>${esc(r.visual)}</div></article>`).join('');
  const count=new Set(rows.map(r=>r.first)).size;
  notice('共使用 '+count+' 张首帧。'+(count===1&&rows.length>1?'仍在重复用同一张图，请检查理由。':'请核对后应用。'));
  q('[data-p=apply]').disabled=false;
  q('[data-results]').scrollIntoView({block:'start'});
 }
 async function prepare(){
  if(packet)return packet;
  const choices=takes.map((t,i)=>{
   const options=all('[data-cell="'+i+'"]:checked').map(el=>el.value);
   const lock=q('[data-lock="'+i+'"]').checked?t.first:'';
   if(!options.length||lock&&!options.includes(lock))throw Error(t.id+' 缺少候选图或锁定图未勾选。');
   return {options,lock};
  });
  const images=[];
  for(const p of photos.filter(p=>choices.some(r=>r.options.includes(p.id)))){
   p.mediaId||=await imageMedia(p);
   images.push({name:p.id,mediaId:p.mediaId});
  }
  packet=await api('/api/grok/web/photo-prepare',photoTask(source,takes,parts,choices,images));
  q('[data-prepared]').hidden=false;q('[data-path]').textContent=packet.savedPath;
  return packet;
 }
 async function poll(id,v){
  if(!box.open||version!==v)return;
  try{
   const {job}=await api('/api/jobs/'+id);
   if(!box.open||version!==v)return;
   if(job.status==='done'){
    if(job.result.analysisId!==packet.token)throw Error('选图任务编号已变更。');
    preview(job.result.takes);return;
   }
   if(!['queued','running','waiting_reply'].includes(job.status))throw Error(job.error||'自动选图暂停，请手动回填。');
   notice(job.partial?.message||'等待 Grok 网页处理，任务已保存在后台。');
   timer=setTimeout(()=>poll(id,v),3800);
  }catch(err){notice(err.message+' 可用上方文件夹手动选图。');}
 }
 box.onclick=async ev=>{
  const action=ev.target.closest('[data-p]')?.dataset.p;if(!action)return;
  if(action==='close')return box.close();
  if(busy)return;
  busy=true;all('input,button:not([data-p=close]):not([data-p=apply])').forEach(el=>el.disabled=true);
  try{
   if(action==='apply'){
    if(!checked)throw Error('请先检查本次回复。');
    apply(checked);box.close();return;
   }
   notice('正在准备本次勾选的商品图…');
   const p=await prepare();if(!box.open)return;
   if(action==='local'){notice('已保存 '+p.count+' 张编号图和任务文字。未发送。');q('[data-prepared]').scrollIntoView({block:'nearest'});}
   if(action==='copy')notice(await copyText(p.prompt)==='copied'?'已复制，记得同时上传编号图。':'请复制文件夹中的任务文字。');
   if(action==='folder'){await api('/api/grok/web/photo-open',{id:p.id});notice(p.savedPath);}
   if(action==='start'){
    const {jobId}=await api('/api/grok/web/photo-start',{id:p.id,confirmed:true});
    clearTimeout(timer);await poll(jobId,++version);
   }
   if(action==='check'){
    clearTimeout(timer);version++;checked=null;q('[data-p=apply]').disabled=true;q('[data-results]').replaceChildren();
    const reply=JSON.parse(q('textarea').value.trim().replace(/^`{3}(?:json)?\s*|\s*`{3}$/gi,''));
    preview((await api('/api/grok/web/photo-check',{id:p.id,reply})).takes);
   }
  }catch(err){notice(err instanceof SyntaxError?'请粘贴完整的 JSON 选图回复。':err.message);}
  finally{busy=false;all('input,button:not([data-p=close]):not([data-p=apply])').forEach(el=>el.disabled=false);}
 };
 box.onclose=()=>{version++;clearTimeout(timer);box.remove();};
 box.showModal();
}
