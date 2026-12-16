import {webScript} from './canvas-stage.mjs';
import {failureHint} from './script-review.mjs';
import {languages,roles,scriptStatus,takeResult} from './storyboard.mjs';
import {ownImages} from './generation-package.mjs?v=20261211-segment-script-1';

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const back=()=>parent.postMessage({type:'meiying:edit-sequence'},location.origin);
export const inGenerationStage=()=>new URLSearchParams(location.search).get('stage')==='5'&&parent!==window;

export function generationState(s){
 const c=s.canvasCreation,job=c.rewriteJob;
 const status=scriptStatus(s);
 if(webScript(c))return status.stale?'changed':'ready';
 if(!job)return 'missing';
 if(status.requestId!==job.requestId||c.sequenceEdited)return 'changed';
 if(status.active)return 'working';
 if(job.loadError)return 'failed';
 if(status.pending)return 'candidate';
 if(job.applied&&c.shots?.length&&!status.stale)return 'ready';
 return 'failed';
}

export function installGenerationCanvas(h){
 const host=document.createElement('section');
 host.id='generation-canvas';
 document.body.append(host);
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./generation-canvas.css',import.meta.url);document.head.append(css);
 let previous='',busy=false,loadError='',networkError='';
 const statusText=(c,job)=>c.approvedHash?'可在分镜画布里用即梦或 Grok 制作视频。':esc(job?.reviewNotes?.join(' ')||'核对商品、口播和镜头提示词后，再确认脚本。');
 const btn=(key,label,cls='')=>'<button type="button" class="'+cls+'" data-gc="'+key+'">'+label+'</button>';
 function show(){
  const state=h.state(),c=state.canvasCreation,job=c.rewriteJob;
  let stage=generationState(state);
  const auto=stage==='candidate'&&job?.generationBoard&&!loadError;
  if(auto){
   try{takeResult(state);h.save();stage='ready';}
   catch(e){loadError=e.message;stage='failed';}
  }
  if(loadError)stage='failed';
  const ready=stage==='ready',working=stage==='working';
  const rows=c.segmentMatches||[],images=ownImages(state.product);
  const id=job?.id||'';
  const signature=JSON.stringify([stage,id,job?.status,c.approvedHash,c.shots,networkError,loadError]);
  if(previous===signature)return;
  previous=signature;
  const labels={working:'脚本生成中',ready:c.approvedHash?'脚本已确认':'脚本已生成 · 待审阅',failed:'脚本未生成完整',changed:'编排已变更',missing:'请先完成编排',candidate:'新稿待载入'};
  const detail=loadError||job?.loadError||job?.error||'';
  const hint=networkError&&working?'暂时无法读取进度，正在尝试重新连接。请勿重复提交。':
   working?'已收到你的编排，正在改写口播与画面。完成后会自动填入分镜。':
   ready?(statusText(c,job)):
   stage==='candidate'?'当前版本仍保留。载入新稿后可以逐镜审阅。':
   stage==='changed'?'商品、卖点或镜头已经变化。原任务不会覆盖当前编排。':
   stage==='missing'?'返回第 4 步选择镜头、卖点和配图。':
   failureHint(detail);
  const primary=working?btn('check','刷新进度'):ready?btn('view','查看分镜画布','gc-primary'):stage==='candidate'?btn('load','载入新稿','gc-primary'):stage==='failed'?btn('retry','重新生成脚本','gc-primary'):'';
  const cards=rows.map((row,i)=>{
   const ref=state.library.find(x=>x.id===row.referenceId)||{};
   const shot=ready?c.shots[i]:null;
   const photos=(row.imageIds||[]).map(key=>images.find(x=>x.id===key)).filter(Boolean);
   const tags=(row.factIds||[]).map(key=>{
    const f=state.product.facts.find(x=>x.id===key);
    return '<span title="'+esc(f?.text)+'">'+esc(key)+'</span>';
   }).join('');
   return '<article><div class="gc-role"><b>'+String(i+1).padStart(2,'0')+'　'+esc(roles[ref.kind]||'镜头')+'</b><span>'+esc(row.referenceId)+'</span></div>'+
    '<h3>'+esc(shot?.title||ref.title||'参考镜头')+'</h3>'+
    '<div class="gc-pics">'+photos.map(img=>'<img src="'+esc(h.imageUrl(img.url))+'" alt="'+esc(img.id)+'" title="'+esc(img.id)+'">').join('')+'</div>'+
    '<div class="gc-facts">'+(tags||'借鉴叙事结构')+'</div>'+
    '<p class="gc-ref">原片 '+esc(ref.start)+'–'+esc(ref.end)+' 秒</p>'+
    (shot?'<p>'+esc(shot.text)+'</p>':working?'<div class="gc-lines" aria-hidden="true"><i></i><i></i></div>':'<p class="gc-ref">待填入口播与画面</p>')+'</article>';
  }).join('');
  host.innerHTML='<div class="gc-header"><div><h2>分镜生成画布</h2><p>'+esc(state.product.asin)+' · '+esc(state.product.market)+'　／　'+rows.length+' 个镜头　／　'+(c.targetDuration?'目标 '+esc(c.targetDuration)+' 秒':'自动配时')+'　／　'+esc(languages[c.language]||c.language)+'</p></div>'+btn('edit','返回第 4 步调整')+'</div>'+
   '<div class="gc-status" data-stage="'+stage+'"><div role="status"><strong>'+labels[stage]+'</strong><p>'+hint+'</p></div>'+primary+'</div>'+
   '<div class="gc-track">'+cards+'</div>'+
   (detail?'<details><summary>任务详情</summary><p>'+esc(detail)+'</p><small>'+esc(id)+'</small></details>':'')+
   '<p class="gc-info">本步只生成文字脚本。视频生成需另行确认。</p>';
  if(ready&&!document.querySelector('dialog[open]'))h.output();
 }
 host.addEventListener('click',async e=>{
  const action=e.target.closest('[data-gc]')?.dataset.gc;
  if(!action||busy)return;
  if(action==='edit'){back();return;}
  if(action==='view'){h.output();return;}
  if(action==='load'){h.edit('candidate');return;}
  busy=true;e.target.disabled=true;
  try{
   if(action==='check'){await h.poll();return;}
   if(action==='retry'&&confirm('按当前已保存的编排重新提交一次文字任务？可能使用公司模型额度。')){
    loadError='';networkError='';previous='';await h.generate();
   }
  }catch(err){loadError=err.message;}
  finally{busy=false;e.target.disabled=false;show();}
 });
 document.addEventListener('storyboard-task',event=>{
  networkError=event.detail?.includes('无法读取任务进度')?event.detail:'';
  show();
 });
 show();
 if(generationState(h.state())==='working')h.poll();
 else if(generationState(h.state())==='failed')h.restore().catch(()=>{});
 window.addEventListener('message',event=>{
  if(event.origin===location.origin&&event.source===parent&&event.data?.type==='meiying:rewrite-updated')h.restore().catch(()=>{});
 });
}
