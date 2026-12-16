import {copyText} from './clipboard.mjs';
import {openReference} from './grok-director.mjs';
import {manualReference,promptForOne,grokLinkPrompt,reusableReference} from './single-handoff.mjs';
import {renderBatchResult} from './batch-result.mjs';
import {backendBase} from './backend-base.mjs';
import {filterCandidatePicks,candidateById,catalogVersions,cachedProductImage} from './our-products.mjs?v=20261214-single-1';
import {active,chargeGate,recovery,latestJobs,latestJob,sameVideo,analyzedCount,reverseStatus} from './single-reverse.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const endpoint='/api/catalog-batch';
const unreadKey='meiying-batch-seen-v1';
const button=(action,text,id='',primary=false)=>'<button type="button" data-cq="'+action+'" data-id="'+esc(id)+'" class="'+(primary?'primary':'')+'">'+text+'</button>';

export function oneReference(state,sourceId){
 const product=state.product;
 if(!product?.asin||!product.market)throw Error('先选择具体商品和站点');
 const sources=state.sources||[];
 const picks=sourceId?sources.filter(s=>s.id===sourceId&&s.enabled!==false&&s.url):filterCandidatePicks(product,state.candidatePicks);
 if(picks.length!==1)throw Error('请选择一条参考视频');
 const pick=picks[0],src=[...sources,...state.referenceSources||[]].find(s=>s.url===pick.url);
 const data=src&&state.analyses?.[src.id];
 const record=src&&state.analysisRecords?.[src.id+':v'+src.rev+':a'+data?.rev];
 const parsed=(!record?.sourceSnapshot||record.sourceSnapshot.url===pick.url)&&data?.originalStructured;
 const videoId=sourceId?pick.url.split(/[?#]/)[0].replace(/\/$/,'').split('/').at(-1).replace(/\.mp4$/i,''):pick.id;
 const item={videoId:String(videoId),url:pick.url,title:pick.title||src?.title||'视频参考'};
 if(parsed?.segments?.length)Object.assign(item,{analysis:parsed,raw:data.raw});
 return {product:structuredClone(product),items:[item]};
}
async function api(path,body){
 let r;
 try{
  r=await fetch(backendBase()+path,{signal:AbortSignal.timeout(path==='/api/grok/web/open'?88000:12000),cache:'no-store',
   ...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 }catch{
  throw Error(body===undefined?'连接任务服务失败。请运行「打开视频工作台.cmd」，再刷新状态。':'没有收到服务确认，请先刷新查看原任务，避免重复发送。');
 }
 const data=await r.json();
 if(!r.ok||!data.ok)throw Error(data.error||'任务服务未连接');
 return data;
}
export function installBatch(h){
 const alert=document.createElement('button');
 alert.type='button';alert.className='sr-attention';alert.hidden=true;
 alert.setAttribute('role','status');alert.setAttribute('aria-live','polite');
 document.body.append(alert);
 const dialog=document.createElement('dialog');
 dialog.id='catalog-queue';
 dialog.setAttribute('aria-label','视频反解');
 dialog.innerHTML='<div class="cq-top"><strong>视频反解</strong><div class="sr-nav"><a href="operator-manual.html#rpa" target="_blank" rel="noopener">图文说明书 ↗</a>'+button('close','返回工作台')+'</div></div>'+
  '<div data-result hidden></div><div class="cq-main"><div class="sr-columns"><div data-single></div><section data-manual hidden></section></div><div class="sr-error" role="alert" hidden></div>'+
  '<div class="sr-row"><h3>最近的反解</h3>'+button('more','选择新视频')+'</div><div data-cq-jobs></div></div>';
 document.body.append(dialog);
 const get=q=>dialog.querySelector(q);
 const main=get('.cq-main'),screen=get('[data-single]'),historyList=get('[data-cq-jobs]'),detail=get('[data-result]'),errorBox=get('.sr-error');
 const versions=catalogVersions();
 const dismissed=new Set();
 function showIssue(){
  const problem=latest.find(x=>['needs_attention','failed','interrupted'].includes(x.status)&&!dismissed.has(x.id));
  alert.hidden=dialog.open||!problem;
  if(!problem)return;
  const msg=chargeGate(problem)?'费用待确认':recovery(problem)?'请核对原会话':'自动反解暂停';
  const notice=problem.asin+' · '+msg+'　查看或手动回填 →';
  if(alert.textContent!==notice)alert.textContent=notice;
  alert.onclick=()=>{dismissed.add(problem.id);list(problem.id);};
 }
 dialog.addEventListener('close',showIssue);
 dialog.addEventListener('error',ev=>{
  const img=ev.target;
  if(img.matches?.('.sr-poster img')){
   const note=document.createElement('span');
   note.textContent='暂无视频封面';img.replaceWith(note);
  }
 },true);
 let selection=null,jobId='',records=[],latest=[],online=false,ready=false,busy=false,checking=false,turn=0,loading=false;
 let seen=new Set();
 try{seen=new Set(JSON.parse(localStorage.getItem(unreadKey)||'[]'));}catch{}
 const unread=r=>r.projectId&&!seen.has(r.projectId);
 function markAnalyzed(){
  const p=h.state()?.product;
  for(const el of document.querySelectorAll('figure.cand-video[data-id]')){
   const matches=records.filter(r=>analyzedCount(r,el.dataset.id));
   const same=matches.find(r=>r.asin===p?.asin&&r.market===p?.market);
   const row=same||matches[0];
   const label=el.querySelector('figcaption');
   if(!label||!row)continue;
   label.textContent=same?'已拆解 · '+analyzedCount(row,el.dataset.id)+' 段':'已拆解 · 可复用';
   el.classList.add('has-analysis');
   el.title='此视频已拆解，'+(same?'已入本商品素材库':'可参考其他商品的解析');
  }
 }
 document.addEventListener('studio-view-mounted',markAnalyzed);
 function badge(){
  markAnalyzed();
  showIssue();
  const fresh=latest.filter(unread).length,run=latest.some(active),pause=latest.some(r=>['needs_attention','failed','interrupted'].includes(r.status));
  for(const el of document.querySelectorAll('[data-cq=list]')){
   el.dataset.new=run?'处理中':pause?'待处理':fresh?fresh+' 份新结果':'';
   el.title='视频反解 · '+fresh+' 份新结果';
  }
 }
 function markSeen(r){
  seen.add(r.projectId);badge();
  try{localStorage.setItem(unreadKey,JSON.stringify([...seen].slice(-500)));}catch{}
 }
 function notice(message=''){
  errorBox.hidden=!message;
  errorBox.textContent=message;
  if(message)errorBox.insertAdjacentHTML('beforeend',button('refresh','刷新状态'));
 }
 function close(){
  turn++;loading=false;
  if(/^#(?:reverse|batch)(?:\/|$)/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);
  dialog.close();selection=null;jobId='';detail.hidden=true;main.hidden=false;
  detail.replaceChildren();screen.replaceChildren();delete screen.dataset.source;
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 function show(){
  notice();detail.hidden=true;main.hidden=false;detail.replaceChildren();
  alert.hidden=true;if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
 }
 function current(){
  if(jobId){const old=latestJob(records,jobId);return old&&!old.projectId&&old.total===1?latest.find(r=>r.market===old.market&&r.asin===old.asin&&r.firstVideo===old.firstVideo&&r.total===1)||old:old;}
  if(selection)return sameVideo(latest,selection);
  return latest.find(active)||latest.find(r=>['needs_attention','failed','interrupted'].includes(r.status))||latest[0];
 }
 function hero(r){
  const item=selection?.items[0],p=r||selection?.product;
  if(!p)return '<section class="sr-empty"><h2>选一条参考视频</h2><p>从我方商品匹配 Kalodata 参考，选定后可用 Grok 或即梦反解。</p>'+button('more','选择商品与视频','',true)+'</section>';
  const vid=r?.firstVideo||item?.videoId, key=r?.id||'';
  const [label,description,kind]=reverseStatus(r,online,!!item?.analysis);
  const running=latest.find(x=>active(x)&&x.id!==key);
  const photo=versions.find(x=>x.version.asin===p.asin&&x.version.site===p.market)?.version.images?.[0];
  const video=vid?candidateById(vid)?.video:null;
  const link=video?.url||item?.url;
  let controls='';
  const directGrok=!r&&!item?.analysis&&!running&&/^\d{10,25}$/.test(vid)&&link==='https://live.kalowave.cn/video/'+vid+'.mp4';
  if(kind==='done')controls=button('result','查看结果',key,true)+button('open','打开素材库',key)+button('plan','编排脚本',key);
  else if(kind==='working')controls=button('refresh','刷新状态')+button('cancel','取消任务',key);
  else if(running)controls=button('focus','查看正在处理的视频',running.id,true);
  else if(kind==='grok-recover')controls=button('grok-login','打开 Grok 登录',key)+button('grok-retry',r.submittedAt?'只取回原回复':'继续 Grok 反解',key,true);
  else if(kind==='connect')controls=button('login','打开即梦并登录',key,true)+button('refresh','检查连接');
  else if(kind==='metered')controls=button('metered','确认单次计费…',key,true)+button('retry','重新检查免费资格',key);
  else if(kind==='api')controls=button('retry-api','确认重试 API…',key);
  else if(kind==='recover')controls=button('retry','取回原结果',key,true);
  else if(kind==='retry')controls=button('retry','继续反解这条视频',key,true);
  else controls=button('submit',kind==='reuse'?'直接入库':'即梦自动反解',key,true);
  if(directGrok)controls=button('grok-auto','Grok 自动反解','',true)+button('grok-login','打开 Grok 登录')+controls.replace('class="primary"','class=""');
  if(r?.projectId&&kind!=='done')controls+=button('open','查看已有素材',key);
  const blocked=running&&kind!=='done'&&kind!=='working';
  return '<div class="sr-feature"><div class="sr-poster">'+(video?.cover?'<img alt="参考视频封面" src="'+esc(video.cover)+'">':'<span>视频参考</span>')+
   (/^https:\/\//.test(link)?'<a href="'+esc(link)+'" target="_blank" rel="noreferrer">查看原片 ↗</a>':'')+'</div>'+
   '<div class="sr-body"><div class="sr-meta">'+(photo&&cachedProductImage(photo)?'<img alt="我方商品" src="'+esc(cachedProductImage(photo))+'">':'')+
   '<div><b>'+esc(p.market)+' · '+esc(p.asin)+'</b><p title="'+esc(p.name)+'">'+esc(p.name)+'</p></div></div>'+
   '<div class="sr-id">参考视频　'+esc(vid)+(r?.total>1?' 等 '+r.total+' 条 · 历史任务':'')+'</div>'+
   '<div class="sr-state" data-state="'+kind+'" role="status"><strong>'+esc(blocked?'已有视频正在处理':directGrok?'Grok 网页 / 即梦':label)+'</strong><p>'+esc(blocked?'请先等当前视频处理完成。':directGrok?'首次请登录专用 Grok 窗口。自动反解只发送本条 MP4 直链与拆解要求，使用网页额度。':description+(['failed','interrupted','needs_attention'].includes(r?.status)&&kind!=='metered'?' 可在右侧手动回填。':''))+'</p></div>'+
   '<div class="sr-actions">'+controls+'</div></div></div>';
 }
 const side=get('[data-manual]');
 const drafts=new Map(),originals=new Map();
 async function originalItem(row){
  if(originals.has(row.id))return;
  originals.set(row.id,null);
  try{
   const snapshot=(await api('/api/jobs/'+row.id)).job.payload;
   const item=snapshot.items[0];
   if(snapshot.product.asin===row.asin&&snapshot.product.market===row.market&&item.videoId===row.firstVideo){
    originals.set(row.id,item);
    if(dialog.open&&current()?.id===row.id)render();
   }
  }catch{originals.delete(row.id);}
 }
 function showHandoff(row){
  const picked=selection?.items[0],videoId=row?.firstVideo||picked?.videoId;
  const ref=videoId&&candidateById(videoId);
  const item=picked||(ref&&{videoId,url:ref.video.url,title:ref.item.title})||(row&&originals.get(row.id));
  if(!item&&row?.total===1&&!loading)originalItem(row);
  if(!item||!row&&!selection||row?.total>1||loading){
   side.hidden=true;return;
  }
  const key=JSON.stringify([row?.market||selection.product.market,row?.asin||selection.product.asin,videoId]);
  if(side.dataset.item!==key){
   side.dataset.item=key;
   side.innerHTML='<div class="sr-row"><h3>反解方式</h3><select aria-label="反解方式" data-reverse-mode><option value="grok">Grok · MP4 直链</option><option value="file">Grok · 上传 MP4</option><option value="jimeng">即梦 · 文字任务</option></select></div>'+
    '<div class="sr-row"><b data-provider></b>'+button('copy','复制完整任务','',true)+'</div>'+
    '<textarea readonly rows="4" aria-label="文字版反解任务"></textarea>'+
    '<div class="sr-inline"><a data-chat target="_blank" rel="noreferrer"></a><span data-copy-note role="status"></span></div>'+
    '<p data-sr-help></p>'+button('grok','链接打不开？用关键帧反解')+'<textarea rows="4" aria-label="回填反解结果" placeholder="粘贴完整 JSON，核对原片后入库"></textarea>'+
    '<div class="sr-inline"><span data-sr-fb role="status"></span>'+button('import','校验并入库')+'</div>';
   const [task,reply]=side.querySelectorAll('textarea');
   const mode=side.querySelector('[data-reverse-mode]');
   const syncMode=()=>{
    const jimeng=mode.value==='jimeng',file=mode.value==='file',chat=side.querySelector('[data-chat]');
    task.value=jimeng?promptForOne(item):grokLinkPrompt(item,file);
    chat.href=jimeng?'https://jimeng.jianying.com/ai-tool/generate':'https://grok.com/';
    chat.textContent=jimeng?'打开即梦 ↗':'打开 Grok 对话 ↗';
    side.querySelector('[data-provider]').textContent=jimeng?'即梦文字任务':file?'随原片一同发送':'已含原片链接';
    side.querySelector('[data-copy-note]').textContent='';
    side.querySelector('[data-sr-help]').textContent='';
   };
   mode.onchange=()=>{syncMode();showHandoff(current());};syncMode();
   reply.value=drafts.get(key)||'';
   reply.oninput=()=>{drafts.set(key,reply.value);get('[data-sr-fb]').textContent='';};
  }
  const resolved=!!row?.projectId;
  side.hidden=resolved;
  if(resolved)return;
  get('[data-cq=grok]').hidden=resolved||!!item.analysis;
  get('[data-cq=grok]').disabled=busy||latest.some(active);
  const waiting=active(row);
  const help=get('[data-sr-help]');
  help.textContent=resolved?'已保存到素材库，可直接查看分镜。':waiting?'后台正在处理，请勿重复发送。':row?.provider==='grok-web'?(row.submittedAt?'先从原 Grok 对话取回回复，勿重复提交。必要时粘贴完整 JSON 入库。':'自动反解暂停。可登录后继续，或复制任务手动回填。'):recovery(row)?'请先到原会话复制已有回复，不要重复发送。':({grok:'复制任务到 Grok 普通对话，核实时间和画面后粘贴回复。无需先抽帧。',file:'请在 Grok 中附上同一条 MP4 和任务文字。',jimeng:'复制文字任务至即梦，或使用左侧的自动反解。'})[side.querySelector('[data-reverse-mode]').value];
  const reply=get('[aria-label="回填反解结果"]');
  reply.hidden=resolved;
  reply.nextElementSibling.hidden=resolved;
  get('[data-cq=import]').disabled=busy||latest.some(active)||resolved;
 }
 async function importReply(row,n){
  const reply=get('[aria-label="回填反解结果"]'),key=side.dataset.item;
  const fb=get('[data-sr-fb]');
  fb.textContent='';
  if(!reply.value.trim())throw Error('请先粘贴返回的 JSON。');
  const snapshot=row?(await api('/api/jobs/'+row.id)).job.payload:selection;
  if(turn!==n||key!==side.dataset.item)return;
  const payload=manualReference(snapshot,reply.value);
  const video=payload.items[0];
  if(row&&(snapshot.product.asin!==row.asin||snapshot.product.market!==row.market||video.videoId!==row.firstVideo))throw Error('任务信息变化，请重新打开这条视频。');
  if(!video.analysis.videoId&&!video.analysis.video_id&&!confirm('回复缺少视频编号。请对照原片，确认这 '+video.analysis.segments.length+' 个片段确实来自视频 '+video.videoId+' 后再保存。'))return;
  await sync();
  if(n!==turn||side.dataset.item!==key)return;
  if(latest.some(active)||current()?.id!==row?.id||current()?.projectId)throw Error('任务状态已更新，请先核对已有结果。');
  const response=await api(endpoint,payload);
  drafts.delete(key);
  if(turn!==n)return;
  jobId=response.jobId;selection=null;
  history.replaceState(null,'',location.pathname+location.search+'#reverse/'+jobId);
  fb.textContent='校验通过，正在保存…';
 }
 function render(){
  badge();if(!dialog.open||main.hidden)return;
  const r=current();
  if(r){jobId=r.id;if(!loading)dismissed.add(r.id);}
  const card=loading?'正在读取视频状态…':!ready?'':jobId&&!r?'<p>没有找到这条任务，请从最近的反解中选择。</p>':hero(r);
  if(screen.dataset.source!==card){screen.innerHTML=card;screen.dataset.source=card;}
  screen.querySelectorAll('button').forEach(b=>b.disabled=busy);
  showHandoff(r);
  const rows=latest.filter(x=>x.id!==r?.id).map(x=>{
   const text=x.projectId?x.count+' 个片段':active(x)?'处理中':'待处理';
   const action=x.projectId?'result':'focus';
   return '<div class="sr-line"><div><b>'+esc(x.market)+' · '+esc(x.asin)+'</b>　<span>'+text+'</span><p>'+esc(x.total===1?'视频 '+x.firstVideo:'历史项目 · '+x.total+' 条视频')+'　'+esc(x.name)+'</p></div>'+button(action,x.projectId?'查看结果':'查看任务',x.id)+'</div>';
  }).join('')||'<p class="sr-muted">暂无其他记录</p>';
  if(historyList.dataset.source!==rows){historyList.innerHTML=rows;historyList.dataset.source=rows;}
  historyList.parentNode.querySelector('.sr-row').hidden=!r&&!selection;
 }
 async function sync(){
  const data=await api(endpoint);
  const before=latest;
  records=data.records;latest=latestJobs(records);online=data.browser;ready=true;
  const issue=latest.find(r=>['failed','needs_attention','interrupted'].includes(r.status)&&before.some(x=>x.id===r.id&&active(x)));
  if(issue&&!dialog.open)h.toast(issue.asin+' 反解暂停，点击顶部「反解任务」查看原因或手动回填。');
  const arrived=latest.find(r=>r.projectId&&before.some(x=>x.id===r.id&&!x.projectId));
  if(arrived&&dialog.open&&!main.hidden&&!loading&&!busy&&current()?.id===arrived.id&&!side.querySelector('textarea:focus')&&!get('[aria-label="回填反解结果"]')?.value.trim()){
   navigate('#reverse/'+arrived.id);
  }
  if(arrived&&!dialog.open)h.toast(arrived.asin+' 已入库，点击「反解任务」查看。');
  badge();
 }
 async function poll(){
  if(busy||loading||checking)return;
  checking=true;
  try{await sync();render();}
  catch(err){if(dialog.open&&!main.hidden)notice(err.message);}
  finally{checking=false;}
 }
 async function list(id='',pick=null){
  const n=++turn;jobId=id;selection=pick;loading=true;show();render();
  try{
   await sync();
   const item=pick?.items?.[0];
   if(turn!==n||!item||item.analysis||current())return;
   const prior=records.find(r=>analyzedCount(r,item.videoId));
   if(!prior)return;
   try{
    const {project}=await api('/api/projects/'+encodeURIComponent(prior.projectId));
    if(turn!==n||pick!==selection||current())return;
    const reuse=reusableReference(pick,project);
    if(reuse)pick.items[0]=reuse;
   }catch{if(turn===n)notice('旧解析暂时无法核对。请查看原记录或手动回填。');}
  }
  catch(err){if(turn===n)notice(err.message);}
  finally{if(turn===n){loading=false;render();}}
 }
 async function result(id){
  const n=++turn;loading=true;jobId=id;selection=null;show();main.hidden=true;detail.hidden=false;
  detail.textContent='正在读取入库片段…';
  try{
   await sync();if(n!==turn)return;
   const row=records.find(r=>r.id===id);
   if(!row?.projectId){
    if(row){loading=false;detail.hidden=true;main.hidden=false;render();return;}
    throw Error('未找到这条反解，请查看最近的任务。');
   }
   const {project}=await api('/api/projects/'+row.projectId);
   if(n!==turn)return;
   renderBatchResult(detail,project,id);markSeen(row);
  }catch(err){
   if(n===turn)detail.innerHTML='<p>'+esc(err.message)+'</p>'+button('back','返回视频反解');
  }finally{if(n===turn)loading=false;}
 }
 function route(){
  const match=location.hash.match(/^#(?:batch|reverse)(?:\/([a-f0-9]{32}))?$/);
  if(!match){if(dialog.open)close();return;}
  if(match[1])result(match[1]);else list();
 }
 function navigate(hash){
  if(location.hash===hash)route();else location.hash=hash;
 }
 function focus(id){
  jobId=id;selection=null;
  history.replaceState(null,'',location.pathname+location.search+'#reverse/'+id);
  render();dialog.scrollTop=0;
 }
 async function act(action,id,n){
  const row=id&&records.find(x=>x.id===id);
  if(action==='plan'||action==='open'){
   if(!row?.projectId)throw Error('素材未就绪，请稍后再试');
   const {project}=await api('/api/projects/'+row.projectId);
   if(n!==turn)return;
   if(!project?.state?.library?.length)throw Error('没有可用片段，请核对反解结果。');
   project.state.workspaceStep=action==='plan'?3:2;
   if(action==='plan')project.state.workspaceCanvasMode=true;
   h.load(project);markSeen(row);close();return;
  }
  if(action==='grok-login'){
   const info=await api('/api/grok/web/open',{});
   if(turn===n)notice(info.message.includes('已识别')?'Grok 已登录，返回这里点击自动反解。':'请在专用 Edge 中登录 Grok。完成后回这里点击自动反解或继续。');
   return;
  }
  if(action==='login'){
   await api(endpoint+'/browser',{});
   for(let i=0;i<20;i++){
    if(n!==turn)return;
    await new Promise(r=>setTimeout(r,800));await sync();
    if(online)return;
   }
   throw Error('暂未连接。确认独立即梦窗口已启动后，请刷新状态。');
  }
  // Re-read the task immediately before a write. The status may have changed in a second tab.
  await sync();if(n!==turn||action==='refresh')return;
  const now=current();
  if(action==='cancel'){
   if(now?.id===id&&active(now)&&confirm('停止后续处理？已发送的网页请求仍可能执行并占用额度。'))await api('/api/jobs/'+id+'/cancel',{});
   return;
  }
  const initiating=['submit','grok-auto'].includes(action);
  if((initiating&&now)||(!initiating&&now?.id!==id)||latest.some(active))return;
  let reply;
  if(action==='grok-auto'){
   if(!(await api('/api/health')).grokWebReverse)throw Error('后台尚未更新，请重启工作台后再使用 Grok 自动反解。');
   if(selection?.items.length!==1||selection.items[0].analysis)throw Error('只可选择一条尚未反解的原片。');
   reply=await api(endpoint,{...selection,provider:'grok-web',confirmGrokWeb:true});
  }else if(action==='grok-retry'){
   if(now?.provider!=='grok-web'||now.status==='done')return;
   reply=await api('/api/jobs/'+id+'/retry',{});
  }else if(action==='submit'){
   if(selection?.items.length!==1)throw Error('请选择一条视频');
   if(!online&&!selection.items[0].analysis)return;
   reply=await api(endpoint,selection);
  }else if(action==='metered'){
   if(!online||!chargeGate(now)||!confirm('仅提交视频 '+now.firstVideo+' 的一次反解，可能消耗即梦积分。费用以即梦结算为准，不自动付费重试。确认提交？'))return;
   reply=await api(endpoint+'/'+id+'/once',{videoId:now.firstVideo,confirmMeteredReverse:true});
  }else if(action==='retry-api'){
   if(!now.apiModel||!confirm('仅重试当前视频，可能再次计费。已核对原任务并确认继续？'))return;
   reply=await api(endpoint+'/'+id+'/api-retry',{confirmVideoApi:true});
  }else if(action==='retry'){
   if(!online||now.apiModel||now.status==='done')return;
   reply=await api('/api/jobs/'+id+'/retry',{});
  }
  if(n!==turn)return;
  const nextId=reply?.jobId||reply?.job?.id;
  if(nextId){jobId=nextId;selection=null;history.replaceState(null,'',location.pathname+location.search+'#reverse/'+nextId);}
 }
 document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-cq]');if(!b||b.disabled)return;
  const {cq:a,id}=b.dataset;
  if(a==='close'){close();return;}
  if(a==='grok'){
   const key=side.dataset.item,videoId=JSON.parse(key)[2];
   openReference(videoId,raw=>{
    if(!dialog.open||key!==side.dataset.item||current()?.projectId)throw Error('任务已更改，请重新打开这条参考。');
    const reply=get('[aria-label="回填反解结果"]');
    if(reply.value.trim()&&!confirm('替换当前未入库的回复？'))throw Error('原回复已保留。');
    reply.value=raw;reply.dispatchEvent(new Event('input'));
    get('[data-sr-fb]').textContent='Grok 结果已带回，请核对后点「校验并入库」。';
    reply.focus();
   });return;
  }
  if(a==='copy'){
   const field=side.querySelector('textarea'),msg=get('[data-copy-note]');
   msg.textContent=await copyText(field.value)==='copied'?'已复制完整任务':'已选中，请按 Ctrl+C';
   return;
  }
  if(busy)return;
  if(a==='more'){close();h.more();return;}
  if(a==='result'){navigate('#reverse/'+id);return;}
  if(a==='back'){navigate('#reverse');return;}
  if(a==='focus'){focus(id);return;}
  if(a==='list'){navigate('#reverse');return;}
  if(a==='add'||a==='source'){
   try{await list('',oneReference(h.state(),a==='source'?b.dataset.source:undefined));}
   catch(err){h.toast(err.message);}
   return;
  }
  const n=turn;
  busy=true;notice();b.disabled=true;
  if(a==='login')b.textContent='正在连接即梦…';
  if(a==='grok-login')b.textContent='正在连接 Grok…';
  try{
   if(a==='import')await importReply(current(),n);else await act(a,id,n);
   if(n===turn&&a!=='login'&&a!=='refresh')await sync();
  }catch(err){
   if(n===turn){
    if(a==='import'&&get('[data-sr-fb]'))get('[data-sr-fb]').textContent=err.message;
    else if(main.hidden)detail.prepend(document.createTextNode(err.message));
    else notice(err.message);
   }
  }finally{
   if(b.isConnected)b.disabled=false;
   busy=false;
   if(a==='login'||a==='grok-login')delete screen.dataset.source;
   render();
  }
 });
 window.addEventListener('hashchange',route);
 route();if(!dialog.open)poll();
 setInterval(()=>{badge();if(dialog.open||!document.hidden)poll();},4000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
}
