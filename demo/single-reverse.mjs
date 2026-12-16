// One visible task for each retry chain. Never discard an earlier project link.
export const active = r => ['queued','running','waiting_reply'].includes(r?.status);
export const chargeGate = r => r?.status==='needs_attention' && r.total===1 && r.firstVideo && !r.apiModel && /0积分|本次免费/.test(r.error);
export const recovery = r => !!r && !r.apiModel && (!!r.submittedAt || /原会话|取回|已提交|不会再次发送|发送状态未知/.test(r.error));
export function latestJobs(records){
 const superseded=new Set(records.map(r=>r.retryOf).filter(Boolean));
 const rows=records.filter(r=>!superseded.has(r.id));
 const unique=new Set();
 const key=r=>JSON.stringify([r.market,r.asin,r.firstVideo]);
 for(const r of rows)if(r.total===1&&(r.projectId||active(r)))unique.add(key(r));
 return rows.filter(r=>{
  if(r.total!==1||r.projectId||active(r))return true;
  if(unique.has(key(r)))return false;
  unique.add(key(r));return true;
 });
}
export function latestJob(records,id){
 const chain=new Set([id]);
 while(true){
  const child=records.find(r=>r.retryOf===id&&!chain.has(r.id));
  if(!child)return records.find(r=>r.id===id);
  id=child.id;
  chain.add(id);
 }
}
export function analyzedCount(row,videoId){
 if(!row?.projectId)return 0;
 return row.videoCounts?.[videoId]||(row.total===1&&row.firstVideo===videoId?row.count:0)||0;
}
export function sameVideo(records,selection){
 const p=selection?.product, item=selection?.items?.[0];
 if(!p||!item)return;
 const matches=records.filter(r=>r.market===p.market && r.asin===p.asin && r.total===1 && r.firstVideo===item.videoId);
 return matches.find(active)||matches.find(r=>r.projectId)||matches[0];
}
export function reverseStatus(row,connected,local=false){
 if(row?.status==='done'&&row.projectId)return ['已入库',row.count+' 个片段已保存。核对原片后，可直接编排脚本。','done'];
 if(row?.provider==='grok-web'){
  if(active(row))return [row.submittedAt?'等待 Grok 回复':'Grok 自动反解',row.message||'正在检查专用窗口，完成后自动入库。','working'];
  return [row.status==='cancelled'?'Grok 任务已停止':'Grok 需要处理',row.error||'请核对登录状态，或用右侧任务手动回填。','grok-recover'];
 }
 if(active(row)){
  if(row.submittedAt||row.status==='waiting_reply')return ['等待即梦回复',row.message||'工作台会自动取回并保存结果。请保持即梦窗口开启。','working'];
  return ['处理中',row.message||'正在准备视频和检查已有解析，暂时无需操作。','working'];
 }
 if(row?.apiModel)return ['需要检查',row.error||'请先核对原模型的用量记录。','api'];
 if(!row&&local)return ['已有解析','将当前视频的已有分镜收录到此商品，无需发送给即梦。','reuse'];
 if(!connected)return ['可用 Grok 或即梦',recovery(row)?'打开独立窗口，恢复原对话后取回结果。不会重新发送。':'右侧可直接复制 Grok 直链任务。使用即梦自动反解时请先登录。','connect'];
 if(recovery(row))return ['请核对原会话',row.error||'确认即梦中的原对话还在，取回结果不会再次发送。','recover'];
 if(chargeGate(row))return ['需要确认费用','即梦没有明确显示本次免费。可先核对账号与积分，或改用手动回填。','metered'];
 if(row&&row.error&&!/请打开独立即梦窗口，确认登录后点继续/.test(row.error))return ['需要处理',row.error,'retry'];
 return [row?'等待继续':'准备反解','请确认独立窗口已登录。仅在即梦明确显示免费时自动发送，可能扣费会先暂停。',row?'retry':'start'];
}
