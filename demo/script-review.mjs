// Timing warnings are derived from the current cut, unlike factual review notes.
export function clearResolvedTiming(rows,target){
 const total=rows.reduce((n,r)=>n+r.duration,0);
 if(!rows.every(r=>Number.isFinite(r.duration)&&r.duration>0)||total<15||total>60)return;
 for(const r of rows){
  if(!Array.isArray(r.blockers))continue;
  r.blockers=r.blockers.filter(x=>x!=='智能改编成片需在15至60秒之间'&&
   !(Math.abs(total-target)<=.01&&x==='镜头总时长与目标'+target+'秒不一致，请在审稿时调整'));
 }
}

export function fitDuration(rows,target){
 if(!Number.isInteger(target)||target<15||target>60||!rows.length||target<rows.length)
  throw Error('请检查目标时长和镜头数，每镜至少需要 1 秒。');
 if(!rows.every(r=>Number.isFinite(r.duration)&&r.duration>0))
  throw Error('请先为每个镜头设置有效时长。');
 const floor=Math.min(4,Math.floor(target/rows.length));
 const times=rows.map(()=>floor);
 for(let n=target-floor*rows.length;n>0;n--){
  const weights=rows.map((r,i)=>r.duration/(times[i]+.5));
  times[weights.indexOf(Math.max(...weights))]++;
 }
 rows.forEach((r,i)=>{r.duration=times[i];});
 clearResolvedTiming(rows,target);
}

// Keep the provider receipt intact. These adjustments only affect the editable review draft.
export function reviewDraft(context,raw){
 const data=JSON.parse(raw),notes=[];
 if(data.requestId!==context.requestId||data.productKey!==context.productKey)throw Error('脚本与当前商品或编排不符');
 const rows=data.shots;
 if(!Array.isArray(rows)||!rows.length)throw Error('没有可载入的镜头');
 const target=context.targetDuration,original=rows.reduce((n,r)=>n+r.duration,0);
 if(Number.isInteger(target)&&target>=15&&target<=60&&original!==target&&target>=rows.length&&rows.every(r=>typeof r.duration==='number'&&Number.isFinite(r.duration)&&r.duration>0)){
  // Allocate whole seconds in proportion to the proposed shots, with a minimum
  // of four seconds whenever the requested total permits it.
  fitDuration(rows,target);
  notes.push('模型原稿 '+Number(original.toFixed(2))+' 秒，已按目标配时至 '+target+' 秒。请试听核对节奏。');
 }
 // Only accept a verbatim quote interrupted by a numeric time annotation.
 // Leave actual mismatches and all other review blockers untouched.
 const marker='；模型引用未能在对应片段原文或画面中定位：',suffix='。请回看来源核对，不作为已验证引用。';
 for(const item of data.replacements||[]){
  const note=item.note||'';
  if(item.action!=='needs_confirmation'||!note.includes(marker)||!note.endsWith(suffix)||!item.evidence)continue;
  const quote=note.slice(note.lastIndexOf(marker)+marker.length,-suffix.length);
  const ref=context.references.find(x=>x.id===item.referenceId);
  const row=rows.find(x=>x.referenceIds?.length===1&&x.referenceIds[0]===item.referenceId);
  if(!ref||!row||quote.length<8||!row.factIds?.some(id=>item.factIds?.includes(id)&&context.product.facts.some(f=>f.verified&&f.id===id&&f.text.includes(item.evidence))))continue;
  const match=[ref.text,ref.visual].find(t=>t&&t.replace(/（\d+(?:\.\d+)?s\s*可见）/g,'').includes(quote));
  if(!match||match.includes(quote))continue;
  const warning='属性待确认：'+item.attribute+'；'+note;
  if(!row.blockers?.includes(warning))continue;
  row.blockers=row.blockers.filter(x=>x!==warning);
  notes.push(item.referenceId+' 已对照原片描述核实引文，仅相差时间标注。请审阅动作。');
 }
 return {shots:rows,notes};
}

// Pre-existing workbench drafts may already be marked "applied". Reconcile
// only the original timings and the exact warnings which the review resolved.
export function repairAppliedDraft(c,context){
 const job=c?.rewriteJob,result=c?.rewriteResult;
 if(!job?.applied||job.status!=='done'||job.reviewNotes!==undefined||c.approvedHash||
    c.sequenceEdited||!c.shots?.length||!result?.raw||result.jobId!==job.id||
    [c.scriptRequestId,job.requestId,result.requestId].some(id=>id!==context.requestId)||
    context.productKey!==c.productKey||c.scriptOrigin!=='product_attribute_agent')return false;
 let original,review;
 try{original=JSON.parse(result.raw).shots;review=reviewDraft(context,result.raw);}
 catch{return false;}
 if(original.length!==c.shots.length||original.some((r,i)=>r.id!==c.shots[i].id||
    r.kind!==c.shots[i].kind||['referenceIds','factIds','imageIds'].some(key=>
     JSON.stringify(r[key])!==JSON.stringify(c.shots[i][key]))))return false;
 const unchanged=c.shots.every((r,i)=>r.duration===original[i].duration);
 const next=structuredClone(c.shots);
 next.forEach((r,i)=>{
  const source=original[i],fixed=review.shots[i];
  if(unchanged)r.duration=fixed.duration;
  if(Array.isArray(r.blockers))r.blockers=r.blockers.filter(warning=>
   !source.blockers?.includes(warning)||fixed.blockers.includes(warning)||
   (!unchanged&&/^(镜头总时长与目标|智能改编成片需)/.test(warning)));
 });
 clearResolvedTiming(next,context.targetDuration);
 if(JSON.stringify(next)===JSON.stringify(c.shots))return false;
 (c.scriptHistory||=[]).push({at:new Date().toISOString(),shots:c.shots,requestId:c.scriptRequestId});
 c.shots=next;
 job.reviewNotes=review.notes.filter(note=>unchanged||!note.startsWith('模型原稿'));
 return true;
}

export function matchingRetry(jobs,record,context){
 if(!record?.id||record.requestId!==context.requestId||record.applied)return null;
 const visited=new Set();
 let current=record;
 while(!visited.has(current.id)&&['failed','needs_attention','interrupted','cancelled'].includes(current.status)){
  visited.add(current.id);
  const child=jobs.find(j=>j.kind==='product_rewrite'&&j.payload?.context?.productKey===context.productKey&&
   j.payload.context.requestId===context.requestId&&j.payload.providerFingerprint&&
   j.idempotency==='rewrite-'+context.requestId+'-'+j.payload.providerFingerprint.slice(0,12)+'-'+current.id);
  if(!child)break;
  current=child;
 }
 return current===record?null:current;
}

export function failureHint(message=''){
 if(/截断|未返回可用正文/.test(message))return '模型没有返回完整脚本。勾选的卖点和图片都已保存，无需重新反解。';
 if(/超时|网络/.test(message))return '未能及时收到模型回复，可能已产生用量。请先在任务中心查看进度。';
 if(/限流|余额/.test(message))return '模型服务暂时受限，请检查额度或稍后重试。';
 if(/密钥|未授权|未配置/.test(message))return '请检查公司模型的连接和授权。';
 return '勾选的镜头、卖点和图片已保留。可重新生成，或返回编排手动回填。';
}
