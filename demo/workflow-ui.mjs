const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const base=()=>`${location.protocol}//${location.hostname}:3015`;
export async function request(path,options={}){const r=await fetch(base()+path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})},signal:options.signal||AbortSignal.timeout(20000)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||`HTTP ${r.status}`);return data;}
export function rebaseMedia(state){
 const visit=obj=>{if(!obj||typeof obj!=='object')return;if(obj.audioMedia?.id)obj.audioMedia.url=base()+'/api/media/'+obj.audioMedia.id;if(obj.serverMedia?.id)obj.serverMedia.url=base()+'/api/media/'+obj.serverMedia.id;if(obj.returnedVideo?.id)obj.returnedVideo.url=base()+'/api/media/'+obj.returnedVideo.id;else if(obj.returnedVideo?.jobId)obj.returnedVideo.url=base()+'/api/output/'+obj.returnedVideo.jobId+'/video.mp4';for(const value of Object.values(obj))if(value&&typeof value==='object')if(Array.isArray(value))value.forEach(visit);else visit(value);};visit(state);return state;
}
export async function upload(file){const r=await fetch(base()+'/api/media',{method:'POST',headers:{'Content-Type':file.type,'X-File-Type':file.type,'X-File-Name':encodeURIComponent(file.name||'media')},body:file,signal:AbortSignal.timeout(180000)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'媒体上传失败');return {...data.media,url:base()+data.media.url};}
const STATUS={queued:'排队中',running:'执行中',done:'完成',failed:'失败',cancelled:'已取消',interrupted:'执行中断',needs_attention:'需要处理'};
const KIND={reverse:'视频反解',adapt:'我方产品改编',refresh:'更新资料',render:'合成MP4',generate:'AI视频生成',translate:'多语翻译',voiceover:'免费本地配音',mix:'审核片段混剪'};
let jobSignature='',hooks,jobs=[],projects=[],dialog,health=false,autoImport=new Set(),seen=new Set(),busy=false;
try{autoImport=new Set(JSON.parse(localStorage.getItem('meiying-pending-workflow-jobs')||'[]'));}catch{}
const remember=()=>{try{localStorage.setItem('meiying-pending-workflow-jobs',JSON.stringify([...autoImport]));}catch{}};
function notice(text){hooks.toast(text);}
function outputUrl(url){return url?.startsWith('/api/')?base()+url:'';}
export async function submit(kind,payload,{auto=false}={}){
 const data=await request('/api/jobs',{method:'POST',body:JSON.stringify({kind,payload,idempotencyKey:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random()})});
 if(auto){autoImport.add(data.job.id);remember();}await refresh();show();notice('任务已保存到队列，可离开页面；稍后在任务中心继续。');return data.job;
}
async function refresh(){
 if(busy)return;busy=true;
 try{
  const statusNode=document.querySelector('#workflow-service-status');const data=await request('/api/jobs');const signature=JSON.stringify(data.jobs.map(j=>[j.id,j.updated]));const changed=signature!==jobSignature;jobSignature=signature;jobs=data.jobs;health=true;
  const count=jobs.filter(j=>['queued','running'].includes(j.status)).length;statusNode.textContent=`服务已连接 · ${count}个待完成任务`;
  for(const j of jobs){if(j.status==='done'&&autoImport.has(j.id)&&!seen.has(j.id)){seen.add(j.id);try{await applyJob(j);autoImport.delete(j.id);remember();}catch(e){notice(e.message+'；结果仍保存在任务中心，可手动导入');}}}
  if(dialog?.open&&changed&&!dialog.contains(document.activeElement?.closest?.('input,textarea')))renderDialog();
 }catch(e){health=false;const el=document.querySelector('#workflow-service-status');if(el)el.textContent='服务未连接 · 请运行启动工作台';}
 finally{busy=false;}
}
async function applyJob(j){
 const result=j.result?.results?.length?j.result:j.partial;
 if(j.kind==='reverse'){const good=(result?.results||[]).filter(r=>r.ok);if(!good.length)throw Error('没有可导入结果');hooks.reverse(good);}
 else if(j.kind==='mix')hooks.mix(j);
 else if(j.kind==='adapt')hooks.adapt(j.result);
 else if(j.kind==='translate')hooks.translation(j);
 else if(j.kind==='voiceover')hooks.audio(j);
 else if(j.kind==='refresh')notice(j.result.message||'更新完成，请刷新页面');
 else if(j.kind==='render'||j.kind==='generate'){hooks.video(j);}
}
function renderDialog(){
 const scroll=dialog.querySelector('.workflow-task-body')?.scrollTop||0;
 dialog.innerHTML=`<div class="workflow-dialog-head"><h2>自动工作流 · 任务与项目</h2><button data-wf="close">关闭</button></div><div class="workflow-task-body"><div class="workflow-actions"><button data-wf="reload">刷新状态</button><button data-wf="login">打开即梦登录</button><button data-wf="refresh-catalog">更新Kalodata全库</button><button data-wf="refresh-products">更新我方产品资料</button><button data-wf="kb-context">读取当前产品知识库依据</button></div><p class="sub">自动任务串行执行。遇到登录、验证码或无法确认免费会停止并保留结果。其他电脑可读取共享项目；本机未保存的编辑不会自动覆盖。</p><section class="workflow-projects"><h3>共享项目与素材</h3><div class="workflow-actions"><input id="shared-project-name" placeholder="新共享项目名称" aria-label="共享项目名称"><button data-wf="new-project">另存共享项目</button><button data-wf="save-project" ${hooks.getState().sharedProject?'':'disabled'}>保存到当前共享项目</button><button data-wf="projects">读取项目列表</button></div><div>${projects.map(p=>`<div class="workflow-project"><b>${esc(p.name)}</b><span>版本${p.revision}</span><button data-wf="load-project" data-id="${esc(p.id)}">读取</button></div>`).join('')||'<p class="sub">点击“读取项目列表”查看服务器已保存的项目。</p>'}</div></section><h3>运行任务</h3>${jobs.map(j=>{
 const results=j.result?.results||j.partial?.results||[];const canImport=results.some(r=>r.ok)||j.status==='done'&&['adapt','translate','voiceover','render','generate','mix'].includes(j.kind);
 const audio=outputUrl(j.result.audioUrl),url=outputUrl(j.result.videoUrl),excel=outputUrl(j.result.excelUrl),srt=outputUrl(j.result.subtitleUrl);
 return `<article class="workflow-job"><div><b>${KIND[j.kind]||esc(j.kind)}</b><span class="workflow-job-status">${STATUS[j.status]||esc(j.status)}</span><small>${new Date(j.created*1000).toLocaleString('zh-CN')}</small></div><p>${esc(j.partial?.message||'')}${j.error?' · '+esc(j.error):''}</p>${results.length?`<div class="workflow-item-results">${results.map(r=>`<p>${r.ok?'✓':'!'} ${esc(r.title||r.videoId||r.sourceId)} ${esc(r.error||'')}</p>`).join('')}</div>`:''}<div class="workflow-actions">${canImport?`<button data-wf="import" data-id="${j.id}">导入已完成结果</button>`:''}${['running','queued'].includes(j.status)?`<button data-wf="cancel" data-id="${j.id}">取消任务</button>`:`<button data-wf="retry" data-id="${j.id}">重试未完成项</button>`}${url?`<a href="${esc(url)}?download=1" download>下载视频</a>`:''}${excel?`<a href="${esc(excel)}?download=1" download>下载拆解Excel</a>`:''}${srt?`<a href="${esc(srt)}?download=1" download>下载字幕</a>`:''}</div>${audio?`<audio controls preload="none" src="${esc(audio)}"></audio>`:''}${url?`<video controls preload="none" src="${esc(url)}"></video>`:''}</article>`;
 }).join('')||'<div class="empty">还没有任务。可选择视频自动反解，或整合脚本后合成视频。</div>'}</div>`;
 dialog.querySelector('.workflow-task-body').scrollTop=scroll;
}
export function show(){if(!dialog){dialog=document.createElement('dialog');dialog.className='workflow-task-dialog';document.body.append(dialog);dialog.addEventListener('click',handle);dialog.addEventListener('close',()=>dialog.querySelectorAll('video,audio').forEach(v=>v.pause()));}renderDialog();if(!dialog.open)dialog.showModal();refresh();}
async function sharedSnapshot(){
 const state=structuredClone(hooks.getState());const map=new Map();
 const visit=async obj=>{if(!obj||typeof obj!=='object')return;if(obj.fileKey){if(!obj.serverMedia){let media=map.get(obj.fileKey);if(!media){const file=await hooks.loadFile(obj.fileKey);if(!file)throw Error(`本机媒体${obj.fileName||obj.filename||obj.fileKey}缺失，未保存不完整共享项目`);media=await upload(file);map.set(obj.fileKey,media);}obj.serverMedia=media;} }
  for(const value of Object.values(obj))if(value&&typeof value==='object')if(Array.isArray(value)){for(const item of value)await visit(item);}else await visit(value);
 };await visit(state);return state;
}
async function handle(e){const b=e.target.closest('[data-wf]');if(!b)return;const a=b.dataset.wf,id=b.dataset.id;b.disabled=true;
 try{
  if(a==='close'){dialog.close();return;}
  if(a==='reload')await refresh();
  if(a==='login'){await request('/api/open-jimeng',{method:'POST',body:'{}'});notice('已在服务电脑打开即梦，完成登录后可重试。');}
  if(a==='refresh-catalog'||a==='refresh-products')await submit('refresh',{target:a==='refresh-products'?'products':'catalog'});
  if(a==='cancel'){await request(`/api/jobs/${id}/cancel`,{method:'POST',body:'{}'});await refresh();}
  if(a==='retry'){const retry=await request(`/api/jobs/${id}/retry`,{method:'POST',body:'{}'});if(['reverse','adapt','translate','voiceover','render','generate','mix'].includes(retry.job.kind)){autoImport.add(retry.job.id);remember();}await refresh();}
  if(a==='import')await applyJob(jobs.find(j=>j.id===id));
  if(a==='kb-context'){const current=hooks.getState().product;const code=current.ourPick?.spu;if(!code)throw Error('请先选择我方产品');const data=await request('/api/product-context',{method:'POST',body:JSON.stringify({code})});hooks.knowledge(data,code);dialog.close();notice('知识库原始依据已带入产品资料，未自动视为已核实');}
  if(a==='projects'){projects=(await request('/api/projects')).projects;renderDialog();}
  if(a==='new-project'||a==='save-project'){
   hooks.saveVisible();const state=await sharedSnapshot(),current=a==='save-project'?state.sharedProject:null,pid=current?.id||('project-'+Date.now());
   const name=dialog.querySelector('#shared-project-name')?.value?.trim();if(name)state.batch=name;
   const data=await request(`/api/projects/${pid}`,{method:'PUT',body:JSON.stringify({state,revision:current?.revision||0})});hooks.shared(data.project);notice('共享项目和媒体已保存，其他电脑可读取。');projects=(await request('/api/projects')).projects;renderDialog();
  }
  if(a==='load-project'){
   if(!confirm('读取共享项目会切换本机当前编辑。请先保存或备份本机内容。继续？'))return;
   const data=await request(`/api/projects/${id}`);data.project.state=rebaseMedia(data.project.state);hooks.loadShared(data.project);dialog.close();
  }
 }catch(e){notice(e.message);}finally{if(b.isConnected)b.disabled=false;}
}
export function installWorkflow(options){hooks=options;const bar=document.createElement('div');bar.className='workflow-service-bar';bar.innerHTML='<span id="workflow-service-status">正在检查服务…</span><button class="primary" id="workflow-center">自动工作流 / 任务中心</button>';document.querySelector('#app').before(bar);bar.querySelector('button').onclick=show;refresh();setInterval(refresh,5000);}
export async function uploadOwned(shot,state){
 const asset=state.library.find(a=>a.id===shot.assetId),media=(asset?.media||shot.media||[])[0];if(!media)throw Error(`“${shot.title}”缺少我方图片/视频，请到素材库绑定`);
 if(media.serverMedia)return media.serverMedia;
 const file=await hooks.loadFile(media.fileKey);if(!file)throw Error('本机素材不存在，请重新上传');media.serverMedia=await upload(file);return media.serverMedia;
}
