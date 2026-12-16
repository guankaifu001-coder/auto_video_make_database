import {mountProjectPrompt} from './grok-project-prompt.mjs';
import {openPhotoPicker,imagePrompt} from './grok-photo-picker.mjs';
import {backendBase} from './backend-base.mjs';
import {createGenerationManifest,creationContext} from './generation-package.mjs?v=20261211-segment-script-1';
import {agentPlan} from './grok-agent.mjs';
import {cachedProductImage} from './our-products.mjs?v=20261210-selection-1';
import {speechStats,distributeSpeech} from './speech-timing.mjs';
import {splitShot,segmentImages} from './shot-production.mjs';
import {copyText} from './clipboard.mjs';
import {imagineTakes,bindPhoto} from './grok-takes.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const role={H:'钩子',S:'卖点',C:'收尾'};
const time=rows=>rows.reduce((n,r)=>n+Number(r.duration),0);
// Build from the active reviewed production plan. A different linked project must never
// become the fallback when someone is working on a specific shot.
export function productionSource(scope,focus,reviewed=[]){
 if(!scope?.valid)throw Error(scope?.issue||'请先确认当前脚本。');
 const {plan}=scope,ctx=plan.context,product=ctx.product;
 const segments=focus?plan.segments.filter(s=>s.id===focus.id):plan.segments;
 if(!segments.length)throw Error('镜头已变化，请重新选择。');
 const facts=(product.verifiedFacts||[]).filter(f=>f.verified!==false);
 const images=new Map();
 const shots=segments.map(s=>{
  const selected=segmentImages(plan,s);
  if(!selected.length)throw Error('请先为 '+s.title+' 选择商品首帧。');
  for(const image of selected)images.set(image.id,image);
  const original=reviewed.find(r=>r.id===s.assetId&&r.duration===s.duration&&r.visual===s.visual);
  return {...(original?.grokPrompts?{grokPrompts:original.grokPrompts}:{}),id:s.id,kind:s.kind,title:s.title,text:s.text||'',visual:s.visual||'',emotion:s.emotion||'',
   duration:Number(s.duration),imageIds:selected.map(i=>i.id),factIds:(s.factIds||[]).filter(id=>facts.some(f=>f.id===id))};
 });
 return {productKey:plan.productKey||ctx.productKey,title:product.name,style:plan.style,
  language:ctx.language||segments[0].prompt?.match(/语言：([a-zA-Z-]+)/)?.[1]||'原文语言',
  facts,images:[...images.values()],shots,lockedTiming:true,shotCode:focus?.code};
}
export function installMemberVideo({web,render,save,getState}){
 const service=(scope,shot)=>scope.owner.videoServices?.[shot.id]==='jimeng'?'jimeng':'grok';
 const toolbar=(scope,shot)=>{
  const grok=service(scope,shot)==='grok';
  return `<div class="gx-switch" role="group" aria-label="生成服务">
   <button type="button" data-ng="service" data-id="grok" aria-pressed="${grok}">Grok 网页会员</button>
   <button type="button" data-ng="service" data-id="jimeng" aria-pressed="${!grok}">即梦 CLI</button></div>`;
 };
 const batchPanel=scope=>`<button type="button" data-ng="gx-plan" ${scope.valid?'':'disabled'}>全稿 · Grok 网页分段</button>
  <button type="button" data-ng="gx-agent" ${scope.valid?'':'disabled'}>Agent · 图文</button>`;
 const panel=scope=>`<div class="gx-panel"><button type="button" class="gx-primary" data-ng="gx-shot" ${scope.valid?'':'disabled'}>用 Grok 网页制作本镜头</button>
  <p class="ng-hint">取首帧、复制指令，前往已登录的 Imagine 确认生成。下载 MP4 后，在下方上传本镜头视频，或到视频库逐段导入。</p></div>`;
 function act(action,id,scope,shot){
  if(action==='service'){
   scope.owner.videoServices||={};scope.owner.videoServices[shot.id]=id;
   save();render();return;
  }
  if(['gx-shot','gx-plan','gx-agent'].includes(action)){
   const c=getState?.()?.canvasCreation;
   const current=c?.production===scope.owner;
   const reviewed=current?c.shots.flatMap(splitShot):[];
   const source=productionSource(scope,action==='gx-shot'?shot:null,reviewed);
   if(current)source.goal=creationContext(getState()).goal;
   return web.open(action==='gx-agent'?'agent':'canvas',source);
  }
 }
 return {service,toolbar,batchPanel,panel,act};
}
export function planLabel(title){
 const name=(title||'').trim().split(/[,，、。|\n]/)[0];
 return name.replace(/^.{1,14}的\s+(?=[A-Za-z])/,'').slice(0,32);
}
export function webShots(source,target){
 const shots=structuredClone(source.shots);
 if(target&&target!==time(shots)){
  const times=distributeSpeech(shots,target,source.language);
  shots.forEach((r,i)=>{r.duration=times[i];delete r.grokPrompts;});
 }
 return shots.flatMap(splitShot);
}
export function webPrompt(source,selected,takes=[]){
 const ids=new Set(selected.flatMap(s=>s.factIds));
 const facts=source.facts.filter(f=>ids.has(f.id)).map(f=>f.id+' '+f.text);
 let start=0;
 const lines=selected.map((s,i)=>{
  const stop=Number((start+s.duration).toFixed(3));
  const timing=`${start}–${stop}s`;start=stop;
  const frames=takes.filter(t=>t.sourceId===s.id);
  return [`${i+1} · ${role[s.kind]} · ${s.title} · ${timing}（${s.duration} 秒）`,
   `配图 ${[...new Set([...s.imageIds,...frames.flatMap(t=>[t.first,...t.referenceImages||[]])])].join(' / ')} · 依据 ${s.factIds.join(' / ')||'无额外主张'}`,
   frames.length?'分段首帧 '+frames.map(t=>t.id+' → '+t.first).join('，'):'建议首帧 '+(s.firstImage||s.imageIds[0]),'原文口播 '+(s.text||'无'),'画面 '+(frames.some(t=>t.photoVisual)?frames.map(t=>t.id+' '+t.first+' '+(t.photoVisual||t.prompt)).join(' / '):frames.length?bindPhoto(s.visual,'本段首帧'):s.visual),'情绪 '+(s.emotion||'自然')].join('\n');
 });
 return ['根据下面的画布分镜制作商品视频，按顺序逐段生成。保留每段独立的画面、配图与卖点对应关系。',
 '若当前窗口不支持直接制作视频，请返回可逐段交给 Imagine 的完整生成提示词，不要声称已经生成。',
 `商品 ${source.title}\n时长 ${time(selected)} 秒 · 9:16 · 口播语言 ${source.language}\n全片风格 ${source.style||'自然真实，色彩与光线统一'}`,
 '仅以随附的我方图片和以下事实为准。不得改款、改变尺寸比例、添加未核实功能或促销。保持部件数量、运动方向和人物一致，不生成画内文字或水印。',
 ...facts,...lines].join('\n\n');
}

export function installWeb({api,getState,imageMedia}){
 const styleLink=document.createElement('link');styleLink.rel='stylesheet';styleLink.href=new URL('./grok-photo-picker.css',import.meta.url);document.head.append(styleLink);
 const dialog=document.createElement('dialog');
 dialog.className='grok-dialog gw-dialog';dialog.setAttribute('aria-label','保存 Grok 视频方案');
 dialog.innerHTML=`<div class="gx-title"><div><small>GROK　/　网页会员</small><h2>分段制作与保存方案</h2></div><button data-gw="close" aria-label="关闭视频方案">×</button></div>
 <div class="gw-top"><div class="gx-buttons"><button data-gw="canvas">画布分镜</button><button data-gw="agent">Agent · 文案与照片</button></div><select aria-label="选择已审画布" data-gw-source></select></div>
 <div class="gw-body">
  <section>
   <div class="gw-takes" data-takes><div class="gx-title"><b>逐段交给 Grok Imagine <small data-take-count></small></b><a href="https://grok.com/imagine" target="_blank" rel="noopener noreferrer">打开 Imagine ↗</a></div>
    <div class="gx-buttons"><select data-take-limit aria-label="每段最长"><option value="6">最长 6 秒</option><option value="10" selected>最长 10 秒</option><option value="15">最长 15 秒</option></select>
    <label><input type="checkbox" data-take-voice>尝试生成口播</label></div>
    <p class="gx-help">在每镜勾选的图片中分配首帧。用图号换图，点片段标题改指令。请核对商品图里的文字和动作。</p>
    <div class="gw-coverage"><span data-coverage></span><button data-gw="reset-frames">恢复原配图</button><button class="gx-primary" data-gw="visual-pick">Grok 看图选首帧</button></div><div data-take-list></div>
   </div>
   <details class="gw-choose" data-gw-canvas><summary>调整分镜、时长与首帧</summary><div class="gx-title"><b>成片时长</b><select aria-label="本次交接时长" data-gw-seconds></select></div>
   <p class="gx-help">调整会重建指令，请先保存已编辑的方案。优先选择无文字的商品实景图。</p><div data-gw-shots></div></details>
   <div data-gw-agent hidden>
   <label data-gw-review-option><input type="checkbox" data-gw-review> 沿用已审分镜、原稿时长和逐段提示词</label>
   <label>商品与制作要求<textarea data-gw-title rows="2" placeholder="商品名称、卖点与风格"></textarea></label>
   <label>文案 / 口播脚本<textarea data-gw-copy rows="7" placeholder="粘贴你的脚本，也可以修改当前稿"></textarea></label>
   <label data-gw-manual-time>预计成片<select data-gw-length><option>30</option><option selected>40</option><option>50</option></select> 秒</label>
   <label>添加商品图<input type="file" data-gw-upload multiple accept="image/jpeg,image/png,image/webp"></label>
   <button data-gw="restore" hidden>恢复原稿配图</button></div>
   <div class="gx-title"><b>随附商品图</b><small data-gw-count></small></div><div data-gw-photos></div>

  </section>
  <section><div class="gx-title"><b data-gw-heading>全片脚本</b><button data-gw="copy">复制全稿</button></div>
   <div data-gw-summary hidden><div data-gw-jump class="gx-buttons"></div><p class="gx-help" data-gw-detail></p></div>
   <textarea rows="12" data-gw-text aria-label="可编辑的网页指令"></textarea>

   <div class="gw-save"><label>方案名称<input data-gw-name maxlength="40" placeholder="例如 米色转角沙发"></label><button class="gx-primary" data-gw="save">保存到文件夹</button></div>
   <p class="gx-help">有商品时自动补上编号和站点，按所选时长保存在「本地视频库 / 视频方案」。修改内容后另存新版。</p>
   <div data-gw-file aria-live="polite"></div>
   <p class="gx-help" data-gw-guide></p>
   <details class="gw-optional"><summary>更多选项</summary><label class="gw-output-mode"><input type="checkbox" data-gw-comfy>附带 ComfyUI 工作流</label>
   <p class="gx-help">自动填写使用专用 Edge 窗口。首次使用请先登录，填好后由你在 Grok 点发送。</p>
   <div class="gx-buttons"><button data-gw="login">打开专用窗口</button><a target="_blank" rel="noopener noreferrer" href="https://grok.com/">打开 Grok ↗</a></div>
   <label class="gw-consent"><input type="checkbox" data-gw-consent>允许上传指令、所选商品图及分镜 JSON（画布模式）至 Grok 网页</label>
   <button data-gw="fill" disabled>填入 Grok 网页</button></details>
  </section>
 </div><div role="status" data-gw-notice></div>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s);
 const text=q('[data-gw-text]'),ok=q('[data-gw-consent]'),select=q('[data-gw-source]'),seconds=q('[data-gw-seconds]');
 const say=msg=>q('[data-gw-notice]').textContent=msg;
 const nameField=q('[data-gw-name]');
 const review=q('[data-gw-review]'),lengthField=q('[data-gw-length]');
 let agent=null;
 let sources=[],source,mode,parts=[],selected=[],photos=[],busy=false,takes=[];
 let pins={},edits={},allocations={},storageKey='',autoText='';
 function forget(t){delete allocations[t.key];delete edits[t.editKey];delete pins[t.key];}
 function remember(){
  try{localStorage.setItem(storageKey,JSON.stringify(pins));localStorage.setItem(storageKey+'-visual',JSON.stringify(allocations));}catch{say('本次换图已生效，浏览器无法记住下次选择。');}
 }
 function photoSummary(){
  const active=new Set(takes.map(t=>t.first));
  q('[data-coverage]').textContent='已用 '+active.size+' / '+photos.length+' 张 · '+(photos.length-active.size?'其余仅作参考':'全部已配图');
  q('[data-gw-count]').textContent=photos.length+' 张';
  q('[data-gw-photos]').innerHTML=photos.map(i=>`<figure><img src="${esc(photoUrl(i))}" alt="${esc(i.id)}" role="button" tabindex="0" title="放大核对商品图"><figcaption>${esc(i.id)} ${mode==='agent'?`<button data-remove-photo="${esc(i.id)}" aria-label="删除图片 ${esc(i.id)}">×</button>`:`<small>${takes.filter(t=>t.first===i.id).map(t=>t.id).join(' · ')||'仅作参考'}</small>`}</figcaption></figure>`).join('');
 }
 const photoUrl=i=>!i?'':i.url.startsWith('/api/media/')?backendBase()+i.url:cachedProductImage(i.url)||i.url;
 function buildTakes(){
  const rows=parts.filter((_,i)=>selected.includes(i));
  const voice=q('[data-take-voice]').checked;
  const available=new Set(photos.map(p=>p.id));
  const validPins=Object.fromEntries(Object.entries(pins).filter(([key,id])=>!allocations[key]&&rows.some(r=>r.imageIds.includes(id))));
  takes=mode==='canvas'&&source?imagineTakes(source,rows,Number(q('[data-take-limit]').value),voice,validPins):[];
  for(const t of takes){
   t.editKey=t.key+':'+voice;
   const a=allocations[t.key];
   if(a&&[a.first,...a.refs].every(id=>available.has(id))){
    t.first=a.first;t.options=[...new Set([...t.options,t.first])];t.photoVisual=a.visual;
    t.referenceImages=a.refs;t.imageReason=a.reason;t.prompt=imagePrompt(t,a,source,voice);
   }
   if(t.editKey in edits){t.prompt=bindPhoto(edits[t.editKey],t.first);if(t.photoVisual)t.photoVisual=t.prompt;}
  }
  if(mode==='canvas'){
   const previous=autoText;
   autoText=rows.length?webPrompt(source,rows,takes):'';
   if(!text.value||text.value===previous)text.value=autoText;
   else if(autoText!==previous)say('已保留手改全稿，请核对图号。分段文件按左侧首帧保存。');
  }
  photoSummary();
  q('[data-takes]').hidden=!takes.length;
  const custom=source?.shots?.some(r=>r.grokPrompts?.length);
  if(custom&&mode==='canvas')say(q('[data-take-limit]').value==='10'&&!q('[data-take-voice]').checked&&Number(seconds.value)===time(source.shots)?'':'已按新设置重建指令。选择原稿时长、最长 10 秒并关闭口播可恢复 Codex 原文。');
  if(takes.length>1&&photos.length>1){
   const max=Math.max(...photos.map(p=>takes.filter(t=>t.first===p.id).length));
   if(max/takes.length>=.65)q('[data-coverage]').textContent+=' · 同图重复 '+max+' 段，建议看图重选';
  }
  q('[data-take-count]').textContent=takes.length+' 段 · '+time(takes)+' 秒';
  q('[data-take-list]').innerHTML=takes.map((t,i)=>`<div class="gw-take"><details><summary><img src="${esc(photoUrl(photos.find(img=>img.id===t.first)))}" alt=""><span><b>${t.id}　${role[t.kind]}</b>　${t.duration} 秒<small>${t.start}–${Number((t.start+t.duration).toFixed(3))}s　·　${esc(t.first)}　⌄</small></span></summary>${t.imageReason?'<p>'+esc(t.imageReason)+'</p>':''}<textarea rows="7" data-take-prompt="${i}" aria-label="${t.id} 生成指令">${esc(t.prompt)}</textarea></details>
    <select data-take-first="${i}" aria-label="${t.id} 首帧">${t.options.map(k=>`<option value="${esc(k)}" ${k===t.first?'selected':''}>${esc(k)}</option>`).join('')}</select>
    <button data-gw="photo" data-idx="${i}">取首帧</button><button data-gw="take" data-idx="${i}">复制指令</button></div>`).join('');
  q('[data-gw-shots]').querySelectorAll('[data-gw-first]').forEach(el=>{
   const row=parts[Number(el.dataset.gwFirst)],frames=new Set(takes.filter(t=>t.sourceId===row.id).map(t=>t.first));
   el.value=frames.size===1?[...frames][0]:'';
  });
 }
 function clear(){
  q('[data-gw-file]').replaceChildren();ok.checked=false;q('[data-gw=fill]').disabled=true;say('');
 }
 function update(){
  clear();
  agent=null;
  q('[data-gw-summary]').hidden=mode!=='agent';
  q('[data-gw-heading]').textContent='全片脚本';
  const rows=parts.filter((_,i)=>selected.includes(i));
  if(mode==='canvas'){
   const ids=new Set(rows.flatMap(r=>r.imageIds));
   photos=source?.images.filter(i=>ids.has(i.id))||[];
   text.value='';
  }else{
   const copy=q('[data-gw-copy]').value.trim();
   const title=q('[data-gw-title]').value.trim();
   q('[data-gw-manual-time]').hidden=review.checked;
   q('[data-gw=restore]').hidden=!source?.images.some(img=>!photos.some(p=>p.id===img.id));
   agent=agentPlan({source:review.checked?source:null,photos,title,copy,seconds:Number(lengthField.value)});
   const original=agent.takes.filter(t=>t.authored).length;
   const count=agent.takes.length;
   q('[data-gw-heading]').textContent='Agent 执行稿 · '+agent.total+' 秒 · '+count+' 段';
   q('[data-gw-jump]').innerHTML=agent.takes.map(t=>`<button data-gw="jump" data-clip="${t.id}" title="${esc(t.origin+' · '+(t.first||'待添加图片'))}">${t.id} · ${t.duration}s</button>`).join('');
   q('[data-gw-detail]').textContent=(review.checked?'Codex 原文 '+original+' 段，按分镜补写 '+(count-original)+' 段。'+(agent.edited?'口播已重新分配，请核对画面。':''):'按照片顺序编排原图运镜，请核对配图。')+'点击编号定位。修改左侧内容会重建全稿。';
   text.value=copy||review.checked?agent.text:'';
   text.scrollTop=0;
   say(agent.issue);
  }
  buildTakes();
 }
 function chooseTime(){
  parts=source?webShots(source,Number(seconds.value)):[];
  selected=parts.map((_,i)=>i);

  q('[data-gw-shots]').innerHTML=parts.map((s,i)=>`<label><input type="checkbox" data-gw-shot="${i}" checked><span><b>${i+1} · ${role[s.kind]}　${esc(s.title)}</b><small>${s.duration} 秒 · ${esc(s.imageIds.join(' / '))}</small></span><select aria-label="第${i+1}段首帧" data-gw-first="${i}"><option value="">分段配图</option>${s.imageIds.map(k=>`<option value="${esc(k)}">首帧 ${esc(k)}</option>`).join('')}</select></label>`).join('')||'<p>请先确认一份画布脚本，或切到 Agent 直接上传商品图和文案。</p>';
  update();
 }
 function setMode(value){
  mode=value;
  q('.gw-output-mode').hidden=value!=='canvas';
  q('[data-gw-guide]').textContent=value==='canvas'?'保存后点「复制 Grok 项目指令」，粘贴到已导入该文件夹的 Grok 项目对话框。单独使用 Imagine 时，上传 G01.jpg 并粘贴 G01.txt 的内容。':'保存后将 storyboard.txt 和商品图导入 Grok 项目，点「复制 Grok 项目指令」，粘贴到项目对话框。';
  q('[data-gw-canvas]').hidden=mode!=='canvas';q('[data-gw-agent]').hidden=mode!=='agent';
  for(const b of dialog.querySelectorAll('[data-gw=agent],[data-gw=canvas]'))b.setAttribute('aria-pressed',String(b.dataset.gw===mode));
  if(mode==='agent'){
   review.checked=!!source?.shots.length;
   q('[data-gw-review-option]').hidden=!review.checked;
   lengthField.value=['30','40','50'].includes(String(time(source?.shots||[])))?String(time(source.shots)):'40';
   photos=source?.images.slice()||[];
   q('[data-gw-title]').value=source?.title||getState()?.product?.name||'';
   q('[data-gw-copy]').value=source?.shots.map(r=>r.text).join(' ')||'';
  }
  chooseTime();
 }
 function use(index,value){
  source=sources[index];const original=time(source?.shots||[]);
  const signature=JSON.stringify([source?.productKey,source?.shots,source?.images?.map(i=>[i.id,i.url])]);
  let hash=2166136261;
  for(const c of signature)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  storageKey='grok-pins-v1-'+source?.productKey+'-'+(hash>>>0);edits={};
  try{pins=JSON.parse(localStorage.getItem(storageKey)||'{}')||{};}catch{pins={};}
  try{allocations=JSON.parse(localStorage.getItem(storageKey+'-visual')||'{}')||{};}catch{allocations={};}
  nameField.value=planLabel(source?.title||getState()?.product?.asin||'');
  const recommended=source?speechStats(source.shots,source.language).target:40;
  const target=source?.lockedTiming||original>=30&&original<=50?original:recommended;
  seconds.innerHTML=[...new Set(source?.lockedTiming?[original]:[target,30,40,50,original])].filter(Boolean).map(t=>`<option value="${t}">${t} 秒${t===original?' · 原稿':t===target?' · 建议':''}</option>`).join('');
  setMode(value);
  q('[data-gw-canvas]').open=!source;
  for(const col of dialog.querySelectorAll('.gw-body section'))col.scrollTop=0;
 }
 async function open(value='canvas',bound=null){
  q('.gw-optional').open=false;
  q('[data-take-limit]').value='10';q('[data-take-voice]').checked=false;q('[data-gw-comfy]').checked=false;
  if(!dialog.open)dialog.showModal();say('正在读取已审画布…');
  sources=[];let failure='';
  if(bound){
   sources=[bound];
   select.innerHTML=`<option value="0">${esc(JSON.parse(bound.productKey).join(' · '))} · ${esc(bound.shotCode||'当前审核稿')} · ${time(bound.shots)} 秒</option>`;
   use(0,value);
   if(bound.shotCode)nameField.value=(nameField.value.slice(0,30)+'_'+bound.shotCode).slice(0,40);
   return;
  }
  try{
   const manifest=createGenerationManifest(getState());
   if(manifest.status==='reviewed_handoff')sources.push({title:manifest.product.name,productKey:manifest.productKey,facts:manifest.product.facts.filter(f=>f.verified),goal:manifest.goal,style:manifest.styleBrief,language:manifest.language,images:manifest.images,shots:manifest.shots});
  }catch{}
  try{
   const linked=(await api('/api/grok/web/linked')).items;
   const p=getState()?.product,sku=p?.asin||p?.sku,site=p?.market||p?.ourPick?.site;
   // Never hand a different SKU or site to Imagine by default.
   const scoped=sku?linked.filter(row=>row.productKey===JSON.stringify([sku,site||''])):linked;
   if(sku&&!sources.length&&getState()?.canvasCreation?.shots?.length&&scoped.length){
    failure='当前稿尚未确认。请先在第 5 步确认本稿，避免使用旧画布。';
   }else sources.push(...scoped);
  }catch(e){failure=e.message;}
  select.innerHTML=sources.map((p,i)=>`<option value="${i}">${esc(JSON.parse(p.productKey).join(' · '))}　${p.id?'历史画布':'当前审核稿'} · 原稿 ${time(p.shots)} 秒</option>`).join('')||'<option>暂无已审画布</option>';
  use(0,value);if(failure)say(failure);
 }
 async function prepare(){
  if(agent?.issue)throw Error(agent.issue);
  if(!text.value.trim()||mode==='canvas'&&!takes.length)throw Error('请先选择至少一个镜头或输入文案');
  if(takes.some(t=>!t.prompt.trim()))throw Error('请补全每段的生成指令再保存。');
  const images=[];
  for(const img of photos){
   if(!img)throw Error('未找到对应商品图，请重新选择首帧。');
    if(!img.mediaId)img.mediaId=await imageMedia(img);
   images.push({name:img.id,mediaId:img.mediaId});
  }
  const rows=parts.filter((_,i)=>selected.includes(i));
  const ids=new Set(rows.flatMap(r=>r.factIds));
  const full=source&&mode==='canvas'&&rows.length===parts.length&&Number(seconds.value)===time(source.shots);
  const exportRows=(full?source.shots:rows).map(r=>{
   const frames=takes.filter(t=>t.sourceId===r.id||full&&t.sourceId.startsWith(r.id+'-part'));
   const firstImages=frames.map(t=>t.first);
   const imageIds=[...new Set([...r.imageIds,...frames.flatMap(t=>[t.first,...t.referenceImages||[]])])];
   const visual=frames.some(t=>t.photoVisual)?frames.map(t=>t.id+' '+t.first+' '+(t.photoVisual||t.prompt)).join('\n'):bindPhoto(r.visual,firstImages.length===1?firstImages[0]:'本段首帧');
   return {...r,imageIds,firstImages,firstImage:firstImages[0],visual};
  });
  const board=mode==='canvas'&&source?{sku:JSON.parse(source.productKey)[0],title:source.title,language:source.language,style:source.style||'',facts:source.facts.filter(f=>ids.has(f.id)).map(({id,text})=>({id,text})),shots:exportRows.map(({id,kind,title,text,visual,emotion,duration,imageIds,factIds,firstImage,firstImages})=>({id,kind,title,text,visual,emotion,duration,imageIds,factIds,firstImage,firstImages}))}:null;
  const [sku,site]=source?JSON.parse(source.productKey):['',''];
  const packet=(await api('/api/grok/web/prepare',{text:text.value,images,board,sku,site,takes:takes.map(({key,options,editKey,...t})=>t),includePhotos:true,grokOnly:!!board&&!q('[data-gw-comfy]').checked,
   planName:nameField.value.trim()||planLabel(board?.title||q('[data-gw-title]').value),
   seconds:board?time(rows):agent.total})).packet;
  const url=backendBase()+packet.path;
  const output=q('[data-gw-file]');
  output.innerHTML=packet.savedPath?`<div class="gw-saved"><b>${packet.reused?'已保存过，沿用此文件夹':'已保存到本机'} · ${packet.fileCount||packet.files.length} 个文件</b>
    <div class="gx-buttons"><button data-gw="open-folder" data-name="${esc(packet.fileName)}">打开文件夹</button><button data-gw="copy-path">复制路径</button></div>
    <span data-gw-path>${esc(packet.savedPath)}</span></div>`:'';
  if(packet.savedPath){
   const vanilla=mode==='canvas'&&!q('[data-gw-comfy]').checked;
   mountProjectPrompt(output,{fileName:packet.fileName,fileCount:packet.fileCount,agent:!vanilla,takes:agent?.takes||takes});
  }
  if(!packet.savedPath){
   for(const name of packet.files.filter(n=>!board&&n==='storyboard.txt'||/^[A-Za-z0-9_-]+\.jpg$/.test(n))){
    const link=document.createElement('a');link.href=url+name+'?download=1';link.download=name;link.textContent='下载 '+name;output.append(link);
   }
  }
  if(packet.savedPath)document.dispatchEvent(new CustomEvent('video-package-saved'));
  if(board)for(const [name,label] of [['storyboard.txt','全片脚本'],['canvas.png','总览图'],['canvas.json','画布 JSON'],['workflow.json','ComfyUI 工作流'],['workflow_api.json','执行配置'],['subtitles.srt','字幕']]){
   if(name.startsWith('workflow')&&!packet.files.includes('comfy/'+name))continue;
   const link=document.createElement('a');link.href=url+name+'?download=1';link.textContent=label;link.download=name;q('[data-gw-file]').append(link);
  }
  output.scrollIntoView({block:'nearest'});
  return packet;
 }
 dialog.addEventListener('input',e=>{
  const t=e.target;
  if(t.matches('[data-take-prompt]')){const take=takes[Number(t.dataset.takePrompt)];take.prompt=t.value;edits[take.editKey]=t.value;clear();}
  if(t===text||t===nameField||t.matches('[data-gw-comfy]'))clear();
  if(t.matches('[data-gw-copy],[data-gw-title]'))update();
 });
 dialog.addEventListener('change',async e=>{
  const t=e.target;
  if(t===ok)q('[data-gw=fill]').disabled=!ok.checked||!text.value.trim()||busy;
  if(t===seconds)chooseTime();
  if(t.matches('[data-take-limit],[data-take-voice]')){clear();buildTakes();}
  if(t.matches('[data-take-first]')){
   const take=takes[Number(t.dataset.takeFirst)];
   // Changing one frame must not reshuffle any other approved take.
   for(const item of takes)if(!allocations[item.key])pins[item.key]=item.first;
   if(allocations[take.key])forget(take);
   pins[take.key]=t.value;clear();buildTakes();remember();
   say(take.id+' 已换为 '+t.value+'，其余片段保持原图。请核对指令中的画面。');
  }
  if(t.matches('[data-gw-first]')){
   const r=parts[Number(t.dataset.gwFirst)];
   for(const item of takes){
    if(item.sourceId===r.id&&allocations[item.key])forget(item);
    if(item.sourceId!==r.id){if(!allocations[item.key])pins[item.key]=item.first;}
    else if(t.value)pins[item.key]=t.value;
    else delete pins[item.key];
   }
   clear();buildTakes();remember();
  }
  if(t===select)use(Number(t.value),mode);
  if(t.matches('[data-gw-length],[data-gw-review]'))update();
  if(t.matches('[data-gw-shot]')){
   selected=[...dialog.querySelectorAll('[data-gw-shot]:checked')].map(el=>Number(el.dataset.gwShot));update();
  }
  if(t.matches('[data-gw-upload]')){
   const files=[...t.files];t.value='';
   if(photos.length+files.length>14||files.some(f=>f.size>20*1024*1024))return say('最多 14 张，每张不超过 20MB');
   for(const file of files)photos.push({id:'PIC'+crypto.randomUUID().slice(0,6),url:URL.createObjectURL(file)});
   update();
  }
 });
 dialog.addEventListener('keydown',e=>{
  if(e.target.matches('[data-gw-photos] img')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();}
 });
 dialog.addEventListener('click',async e=>{
  if(e.target.matches('[data-gw-photos] img')){
   const detail=document.createElement('dialog');
   detail.className='gw-photo-detail';
   detail.innerHTML='<div><b>'+esc(e.target.alt)+'</b><button type="button">关闭预览</button></div>';
   const photo=new Image();photo.src=e.target.src;photo.alt=e.target.alt;
   detail.append(photo);document.body.append(detail);
   detail.onclick=()=>detail.close();detail.onclose=()=>detail.remove();detail.showModal();return;
  }
  if(e.target.closest('.gp-project'))return;
  const b=e.target.closest('button');if(!b||busy)return;
  if(b.dataset.removePhoto){photos=photos.filter(i=>i.id!==b.dataset.removePhoto);update();return;}
  const action=b.dataset.gw;
  if(action==='close'){dialog.close();return;}
  if(action==='reset-frames'){for(const t of takes)forget(t);text.value='';clear();buildTakes();remember();return;}
  if(action==='visual-pick'){
   if(!takes.length||!photos.length)return say('请先选择分镜和本商品图片。');
   const session=storageKey,items=takes;
   return openPhotoPicker({source,takes,photos,parts,photoUrl,api,imageMedia,apply(rows){
    if(!dialog.open||storageKey!==session||items!==takes)throw Error('当前方案已更换，请重新选图。');
    if((text.value!==autoText||takes.some(t=>t.editKey in edits))&&!confirm('应用将按新图重建本次分段指令和全片交接稿，替换本次手动编辑。继续吗？'))return;
    takes.forEach((t,i)=>{forget(t);allocations[t.key]=rows[i];});
    text.value='';clear();buildTakes();remember();say('已按新图更新首帧、取景和分段指令。请保存到文件夹。');
   }});
  }
  if(action==='agent'||action==='canvas'){if(action!==mode)setMode(action);return;}
  if(action==='restore'){
   const extras=photos.filter(p=>!source.images.some(img=>img.id===p.id));
   if(source.images.length+extras.length>14)return say('请先移除部分新增照片，最多保留 14 张。');
   photos=[...source.images,...extras];update();return;
  }
  if(action==='jump'){
   const at=text.value.indexOf('【'+b.dataset.clip+'】');
   if(at<0)return say('请检查全稿中是否保留了本段编号。');
   for(const btn of dialog.querySelectorAll('[data-clip]'))btn.setAttribute('aria-current',String(btn===b));
   const measure=text.cloneNode(false);
   measure.removeAttribute('data-gw-text');
   measure.style.cssText='position:absolute;visibility:hidden;height:0;min-height:0;padding-block:0;overflow:hidden;width:'+text.clientWidth+'px;border:0';
   measure.value=text.value.slice(0,at);
   text.after(measure);
   const top=measure.scrollHeight-parseFloat(getComputedStyle(measure).lineHeight);
   measure.remove();
   text.focus();text.setSelectionRange(at,at);text.scrollTop=top;return;
  }
  if(action==='copy'){
   if(agent?.issue)return say(agent.issue);
   if(!text.value.trim())return say('请先输入文案。');
   say((await copyText(text.value))==='copied'?(agent?'已复制完整执行稿，含逐段视频提示词。':'已复制全片脚本。逐段制作请用左侧各段的「复制指令」。'):'请选中右侧指令后复制。');return;
  }
  if(action==='take'){
   const t=takes[Number(b.dataset.idx)];
   say(await copyText(t.prompt)==='copied'?t.id+' 已复制，请配合 '+t.first+' 在 Imagine 里生成该片段。':'请按 Ctrl+C 复制指令。');return;
  }
  if(action==='copy-path'){say((await copyText(q('[data-gw-path]').textContent))==='copied'?'已复制文件夹路径，粘贴到文件资源管理器地址栏即可打开。':'请复制选中的文件路径。');return;}
  busy=true;dialog.querySelectorAll('button,textarea,select,input').forEach(el=>el.disabled=true);
  try{
   if(action==='open-folder'){
    await api('/api/grok/web/open-folder',{name:b.dataset.name});
    say('已请求在文件资源管理器中打开方案。');
   }else if(action==='photo'){
    const t=takes[Number(b.dataset.idx)],img=photos.find(i=>i.id===t.first);
    if(!img)throw Error('未找到对应商品图，请重新选择首帧。');
    if(!img.mediaId)img.mediaId=await imageMedia(img);
    const r=await fetch(backendBase()+'/api/media/'+img.mediaId);
    if(!r.ok)throw Error('无法获取本镜头首帧，请核对商品图。');
    const blob=await r.blob(),link=document.createElement('a');
    link.href=URL.createObjectURL(blob);link.download=t.id+'_'+t.first+'.'+({'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[blob.type]||'jpg');
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);say('已请求下载 '+link.download+'，请核对首帧后再上传。');
   }else if(action==='login'||action==='fill'){
    if(action==='fill'&&!ok.checked)throw Error('请先核对并允许上传');
    say(action==='login'?'正在打开 Grok 专用窗口…':'正在准备文字和配图，随后在 Grok 网页填写…');
    const data=action==='fill'?{id:(await prepare()).id,approved:true}:{};
    const response=await fetch(backendBase()+'/api/grok/web/'+(action==='fill'?'fill':'open'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(90000)});
    const result=await response.json();
    say(result.message||result.error);
   }else if(action==='save'){
    say('正在保存视频方案…');
    const packet=await prepare();
    say(packet.savedPath?'':packet.warning||'未能保存到本机，请检查保存位置或单独下载文件。');
   }
  }catch(err){say(err.message);}
  finally{busy=false;dialog.querySelectorAll('button,textarea,select,input').forEach(el=>el.disabled=false);ok.checked=false;q('[data-gw=fill]').disabled=true;}
 });
 document.addEventListener('click',e=>{const btn=e.target.closest('[data-grok-web]');if(btn)open(btn.dataset.grokWeb||'canvas');});
 if(window.top===window&&['web','1'].includes(new URLSearchParams(location.search).get('grok')))open();
 return {open};
}
