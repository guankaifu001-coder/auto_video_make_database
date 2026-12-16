import {createGenerationManifest,approvalFingerprint,creationContext,modelPrompt} from './generation-package.mjs?v=20261211-segment-script-1';
const preparing=new WeakSet();
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeLink=value=>{try{const url=new URL(value);return url.protocol==='https:'&&(url.hostname==='jimeng.jianying.com'||url.hostname.endsWith('.jimeng.jianying.com'))?url.href:'';}catch{return '';}};
export function syncForReview(jobs,s){
 const c=s.canvasCreation;
 if(!c?.approvedHash||approvalFingerprint(s)!==c.approvedHash)return null;
 const context=creationContext(s);
 const matches=jobs.filter(j=>{
  const p=j.payload?.packet;
  return j.kind==='dreamina_sync'&&p?.productKey===context.productKey&&p?.requestId===context.requestId&&
   p?.review?.fingerprint===c.approvedHash&&p?.status==='reviewed_handoff';
 });
 return matches.find(j=>j.status==='done'&&j.result?.linked&&safeLink(j.result.webUrl))||matches[0]||null;
}
export function restoreSync(s,jobs){
 const job=syncForReview(jobs,s),c=s.canvasCreation;
 if(!job||job.id===c.dreaminaJob?.id&&job.status===c.dreaminaJob.status)return false;
 const packet=job.payload.packet;
 c.dreaminaPacket=structuredClone(packet);
 c.dreaminaJob={id:job.id,requestId:packet.requestId,fingerprint:packet.review.fingerprint,status:job.status,
  result:job.status==='done'?job.result:null,error:job.error||'',progress:job.partial?.message||'',linked:!!job.payload.linked};
 return true;
}
export function dreaminaPanel(s){const c=s.canvasCreation,status=c.dreaminaStatus,job=c.dreaminaJob,url=safeLink(job?.result?.webUrl);return `<section class="creator-library"><h3>即梦 CLI · 图片与脚本直达画布</h3><p>同步商品图、卖点和脚本，逐镜关联到可编辑的即梦视频草稿。不会提交生成。</p><div class="creator-actions"><button data-ca="dreamina-status">检查CLI连接</button><button data-ca="dreamina-sync">同步已审阅脚本与图片</button><button data-ca="dreamina-generate">带入即梦视频生成</button>${job?'<button data-ca="dreamina-poll">查看同步进度</button>':''}</div>${status?`<p>${esc(status.message)}${status.authenticated?' · 账号 '+esc(status.displayName):''}</p>`:''}${job?`<p>同步状态：${esc(job.status)} ${esc(job.error||'')}</p>`:''}${job?.result?`<p>已同步${job.result.imageCount}张图片、${job.result.scriptCount}段脚本；尚未生成视频。</p>`:''}${url?`<a href="${esc(url)}" target="_blank" rel="noreferrer">打开即梦画布 ↗</a>`:''}</section>`;}
export async function dreaminaAction(act,s,{request,persist,refresh,toast,uploadImage}){const c=s.canvasCreation;
 if(act==='dreamina-generate'){
  const packet=createGenerationManifest(s);if(packet.status!=='reviewed_handoff')throw Error('请先审阅并确认当前脚本：'+packet.issues.join('；'));
  const fingerprint=packet.review.fingerprint,media=[];c.dreaminaUploads||={};
  for(const image of packet.images){const key=JSON.stringify([image.id,image.url]);if(!c.dreaminaUploads[key])c.dreaminaUploads[key]=await uploadImage(image);media.push({id:c.dreaminaUploads[key],name:image.id,url:'/api/media/'+c.dreaminaUploads[key]});persist();}
  if(creationContext(s).requestId!==packet.requestId||approvalFingerprint(s)!==fingerprint)throw Error('上传期间资料已改变，请重新核对脚本');
  const prompt=modelPrompt(packet,'jimeng').replace('仅在确认当前账号免费和模型支持时手动提交。','本次通过CLI报价，需用户明确确认积分上限后才提交。');
  localStorage.setItem('meiying-jimeng-handoff',JSON.stringify({title:packet.product.name,prompt,duration:packet.durationSeconds,images:media,requestId:packet.requestId,reviewFingerprint:fingerprint,shots:packet.shots.map(shot=>({title:shot.id+' · '+shot.title,prompt:modelPrompt(packet,'jimeng',shot).replace('仅在确认当前账号免费和模型支持时手动提交。','本次通过CLI报价，需用户明确确认积分上限后才提交。'),duration:shot.duration,images:media.filter(i=>shot.imageIds.includes(i.name))}))}));
  window.dispatchEvent(new CustomEvent('meiying:open-jimeng',{detail:{handoff:true}}));toast('已带入审核脚本和我方图片；先获取报价，再由你确认是否生成。');return true;
 }
 if(act==='dreamina-status'){c.dreaminaStatus=await request('/api/dreamina/status');persist();refresh(true);return true;}
 if(act==='dreamina-sync'){
  const packet=createGenerationManifest(s);if(packet.status!=='reviewed_handoff')throw Error('请先审阅并确认脚本：'+packet.issues.join('；'));
  if(preparing.has(c))throw Error('图片正在准备，请稍候');
  if(c.dreaminaJob?.requestId===packet.requestId&&c.dreaminaJob?.fingerprint===packet.review.fingerprint&&(['queued','running'].includes(c.dreaminaJob.status)||(c.dreaminaJob.status==='done'&&c.dreaminaJob.result?.linked))){toast('该版本已有同步任务，请查看进度或打开画布');return true;}
  preparing.add(c);
  try{
   toast('正在准备我方图片，完成后同步到即梦画布');
   c.dreaminaUploads||={};
   const existing=c.dreaminaJob;
   const same=existing?.requestId===packet.requestId&&existing?.fingerprint===packet.review.fingerprint;
   if(!same||!c.dreaminaPacket)for(const image of packet.images){const key=JSON.stringify([image.id,image.url]);if(!c.dreaminaUploads[key])c.dreaminaUploads[key]=await uploadImage(image);image.mediaId=c.dreaminaUploads[key];persist();}
   if(creationContext(s).requestId!==packet.requestId||approvalFingerprint(s)!==packet.review.fingerprint)throw Error('上传期间脚本或资料已变化，请重新审阅后同步');
   // Reuse the exact reviewed snapshot on retries and upgrades.
   const frozen=same&&c.dreaminaPacket?c.dreaminaPacket:packet;
   const result=await request('/api/jobs',{method:'POST',body:JSON.stringify({kind:'dreamina_sync',payload:{packet:frozen,linked:true},idempotencyKey:'dreamina-graph-'+packet.requestId+'-'+packet.review.fingerprint+'-'+(same?existing.id:'initial')})});
   c.dreaminaPacket=structuredClone(frozen);c.dreaminaJob={id:result.job.id,status:result.job.status,requestId:packet.requestId,fingerprint:packet.review.fingerprint,linked:true,result:result.job.status==='done'?result.job.result:null,error:result.job.error||''};persist();refresh(true);toast('同步任务已提交；不消耗生成积分');return true;
  }finally{preparing.delete(c);}
 }
 if(act==='dreamina-poll'){if(!c.dreaminaJob)throw Error('尚未同步到即梦');const record=c.dreaminaJob;const {job}=await request('/api/jobs/'+record.id);if(c.dreaminaJob!==record||job.id!==record.id)return true;Object.assign(c.dreaminaJob,{status:job.status,error:job.error||'',progress:job.partial?.message||''});if(job.status==='done')c.dreaminaJob.result=job.result;persist();refresh(true);return true;}
 return false;
}
