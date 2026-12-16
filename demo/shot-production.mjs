import {partitionSpeech} from './speech-timing.mjs';
import {createGenerationManifest,modelPrompt,approvalFingerprint} from './generation-package.mjs?v=20261211-segment-script-1';
import {adaptationContext,assessmentIssues,reviewFingerprint,canonical} from './segment-flow.mjs?v=20261211-assessment-repair-1';

export function splitShot(shot){
 if(shot.duration<=15)return [shot];
 const count=Math.ceil(shot.duration/15);
 const cut=i=>Number((i*shot.duration/count).toFixed(Number.isInteger(shot.duration)?0:3));
 const phrases=partitionSpeech(shot.text,count);
 let promptOffset=0;
 return Array.from({length:count},(_,i)=>{
  const start=cut(i);
  const end=i===count-1?shot.duration:cut(i+1);
  const text=phrases[i];
  const part=(i+1)+'/'+count;
  const next=promptOffset+Math.ceil(Number((end-start).toFixed(3))/10);
  const prompts=shot.grokPrompts?.slice(promptOffset,next);
  promptOffset=next;
  return {...shot,...(prompts?{grokPrompts:prompts}:{}),id:shot.id+'-part'+(i+1),title:shot.title+' · '+part,duration:Number((end-start).toFixed(3)),text,
   visual:shot.visual+'。长镜头分段 '+part+'，仅执行原动作第 '+start+'–'+end+' 秒范围，保持构图、主体和运动方向连续，不重播整段。'};
 });
}
// Both editors resolve the same immutable segment plan, not a copied generator form.
export function canvasPlanPayload(state){
 const pack=createGenerationManifest(state);
 if(pack.status!=='reviewed_handoff')throw Error('请先审阅当前画布脚本：'+pack.issues.join('；'));
 const fingerprint=approvalFingerprint(state);
 const product={...state.product,asin:pack.product.asin,site:pack.product.market||'',images:state.product.images||[],verifiedFacts:pack.product.facts.filter(f=>f.verified),operations:pack.product.operations};
 const rows=pack.shots.flatMap(splitShot).map(shot=>({...shot,assetId:shot.id,reviewed:true,prompt:modelPrompt(pack,'jimeng',shot).replace('仅在确认当前账号免费和模型支持时手动提交。','本镜头使用即梦CLI，报价确认后才提交生成。')}));
 return {context:{schema:'canvas-production-v1',...(pack.styleBrief?{adaptation:'B'}:{}),recipeId:'canvas-'+fingerprint,productKey:pack.productKey,productRev:state.product.rev,canvasReview:fingerprint,referenceImages:pack.images,product,parts:rows.map(r=>({assetId:r.assetId,kind:r.kind,duration:r.duration,imageIds:r.imageIds}))},style:[pack.styleBrief,pack.scenario,pack.audience,'严格保持已审阅脚本的产品外观与场景连贯性'].filter(Boolean).join('；'),reviewed:true,approvedAt:pack.review.at,rows};
}
export function canvasProduction(state){
 const binding=state.canvasCreation?.production;
 if(!binding)return null;
 const current=JSON.stringify([state.product.asin||state.product.ourPick?.asin||state.product.name||'',state.product.market||state.product.ourPick?.site||'']);
 if(state.canvasCreation.productKey!==current||binding.plan?.context?.productKey&&binding.plan.context.productKey!==current)return null;
 let valid=false,issue='画布脚本或商品已修改，请重新审核并准备镜头；原视频仍保留。';
 try{const pack=createGenerationManifest(state);valid=pack.status==='reviewed_handoff'&&binding.fingerprint===approvalFingerprint(state);if(valid)issue='';}catch{}
 return {owner:binding,plan:binding.plan,valid,issue,kind:'canvas'};
}
export function recipeProduction(state){
 const recipe=state.recipes?.find(r=>r.id===state.activeRecipe);
 if(!recipe?.segmentPlan)return null;
 const context=adaptationContext(recipe,state.product),issues=assessmentIssues(recipe.assessment,context,true);
 const valid=!issues.length&&canonical(recipe.segmentPlan.context)===canonical(context)&&recipe.planFingerprint===reviewFingerprint(recipe.assessment);
 return {owner:recipe,plan:recipe.segmentPlan,valid,issue:issues[0]||(!valid?'剧本已修改，请重新审阅并准备片段。':''),kind:'recipe'};
}
export function productionScope(state,kind='canvas'){
 return kind==='recipe'?recipeProduction(state):canvasProduction(state);
}
export function productionSummary(scope){
 if(!scope?.plan)return {total:0,generated:0,reviewed:0,hasResult:false};
 const clips=scope.plan.segments.map(s=>s.versions.find(v=>v.id===scope.owner.mixSelection?.[s.id]?.clipId)||s.versions.find(v=>v.reviewed)||s.versions[0]);
 return {total:clips.length,generated:clips.filter(Boolean).length,reviewed:clips.filter(v=>v?.reviewed).length,hasResult:!!scope.owner.mixResult,valid:scope.valid};
}
export function tasksForPlan(tasks,plan){const ids=new Set(plan?.segments.map(s=>s.id)||[]);return tasks.filter(t=>ids.has(t.settings?.segmentId));}
export function segmentImages(plan,segment){
 const part=plan.context.parts.find(p=>p.assetId===segment.assetId),ids=part?.imageIds||part?.ownDraft?.imageIds;
 const selected=plan.context.referenceImages||plan.context.canvasDraft?.images;
 if(selected&&ids?.length)return selected.filter(i=>ids.includes(i.id));
 const urls=plan.context.product.images||[];
 return urls.map((url,i)=>({id:'IMG'+String(i+1).padStart(2,'0'),url})).filter(i=>!ids?.length||ids.includes(i.id));
}
export function generationSettings(plan,segment,selection,mediaIds){
 if(!plan.segments.some(s=>s.id===segment.id))throw Error('镜头不属于当前计划');
 return {...selection,title:plan.context.product.name+' · '+segment.code+' · '+segment.title,prompt:segment.prompt,duration:segment.duration,mediaIds,segmentId:segment.id};
}
