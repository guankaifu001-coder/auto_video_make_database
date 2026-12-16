import {captureLibraryOwner} from './library-ownership.mjs';
import {ownProductSnapshot} from './reverse-history.mjs?v=20261210-history-1';
import {clone} from './domain.mjs?v=20261209-duration-1';
export {extractAnalysisJson,extractAnalysisResult} from './reverse-json.mjs?v=20261211-quote-compat-1';
export function batchFromResults(results){return {kind:'meiying_reverse_batch',schema:'three-frequency-v1',videos:results.filter(r=>r?.ok&&r.analysis).map(r=>({videoId:r.videoId,url:r.url,title:r.title||'',sourceId:r.sourceId,sourceRev:r.sourceRev,productId:r.productId,raw:r.raw||'',analysis:clone(r.analysis)}))};}
export function migrateReverseReview(state){
 if(state.reverseReviewPolicy===1)return;
 let changed=false;for(const a of state.library||[])if(a.origin==='reverse'&&a.confirmed){a.confirmed=false;a.rev=(a.rev||0)+1;changed=true;}
 if(changed)for(const r of state.recipes||[])r.checks=[];
 state.reverseReviewPolicy=1;
}
function normalizeVideo(video,batch){
 const analysis=video.analysis?clone(video.analysis):{script_type:video.scriptType||'',language:video.language||'',dna:video.dna||'',notes:video.notes||'',segments:(batch.segments||[]).filter(r=>String(r['视频'])===String(video.videoId)).map(r=>({label:r['段'],start:r['起'],end:r['止'],text_zh:r['中文']||'',text_en:r['原文']||'',visual:r['画面']||'',hook_type:r['钩子类型']||'',selling_point:r['卖点']||'',selling_point_tier:r['分级']||''}))};
 if(!Array.isArray(analysis.segments)||!analysis.segments.length)throw Error('反解结果缺少镜头列表');
 return analysis;
}
function segmentKind(s,index){
 const raw=String(s.label??s.kind??s.segment_type??'').trim().toUpperCase();
 const kind=/^B[1-9]\d*$/.test(raw)?'S':{A:'H',B:'S',C:'C',H:'H',S:'S'}[raw];if(!kind)throw Error(`第${index+1}段类型“${raw||'未填写'}”无法识别；支持A/B/C、H/S及B1、B2等卖点编号，不按位置补钩子或收尾`);return kind;
}
function analysisTag(kind,s){
 if(kind==='C')return '产品定格';
 if(kind==='S'){const raw=String(s.display_type||'').trim();return {'使用场景':'B1使用场景','效果对比':'B2效果对比','证据链':'B3证据链','美好呈现':'B4美好呈现'}[raw]||raw||'待分类';}
 const raw=String(s.hook_type||'').trim();return {'视觉':'视觉/感官钩子','视觉/生理':'视觉/感官钩子','视觉·生理':'视觉/感官钩子','视觉钩子':'视觉/感官钩子','场景':'场景钩子','痛点':'痛点钩子','情绪':'情绪钩子','文案':'文案钩子','信任':'信任钩子','互动':'互动钩子','营销':'促销钩子','营销·促销':'促销钩子','对比':'对比钩子','功能':'功能钩子','无':'待分类'}[raw]||raw||'待分类';
}
export function importReverseBatch(input,batch){
 const state=clone(input),sourceIds=[];let added=0,updated=0;
 state.sources||=[];state.referenceSources||=[];state.analyses||={};state.library||=[];state.analysisRecords||={};
 for(const video of batch.videos||[]){
  if(!video.videoId||!/^https?:\/\//.test(video.url||''))throw Error('反解结果缺少有效视频来源');
  const all=[...state.sources,...state.referenceSources];
  let src=video.sourceId?all.find(s=>s.id===video.sourceId):state.sources.find(s=>s.url===video.url);
  if(video.sourceId&&(!src||src.url!==video.url||(video.sourceRev!=null&&src.rev!==video.sourceRev)))throw Error('来源视频或版本已变化，未覆盖现有拆解，请重新提交当前来源。');
  if(!src){src={id:`REV-${video.videoId}`,rev:1,url:video.url,title:video.title||`反解视频 ${video.videoId}`,enabled:true,slot:1,productId:video.productId||null,sourceKind:'reverse',duration:null};if(all.some(s=>s.id===src.id))throw Error('来源编号冲突，请核对视频链接');state.sources.push(src);}
  else if(!state.sources.some(s=>s.id===src.id)){state.referenceSources=state.referenceSources.filter(s=>s.id!==src.id);state.sources.push(src);}
  const a=normalizeVideo(video,batch),reportedDuration=Number(a.duration_seconds??a.actual_duration??a.metadata?.duration_seconds);
  const duration=Number(src.duration)>0?Number(src.duration):Number.isFinite(reportedDuration)&&reportedDuration>0?reportedDuration:null;
  const segments=a.segments.map((s,index)=>{
   const kind=segmentKind(s,index,a.segments.length);
   const start=Number(s.start),end=Number(s.end);if(typeof s.start==='boolean'||typeof s.end==='boolean'||s.start==null||s.end==null||s.start===''||s.end===''||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||(duration&&end>duration))throw Error(`视频${video.videoId}片段时间无效或超过原片时长。`);
   return {key:`reverse:${video.videoId}:${index}`,kind,start,end,sourceLabel:s.label??s.kind??s.segment_type??'',evidence:s.evidence||'',method:s.method||'',title:s.name||`${s.label}｜${String(s.text_zh||s.text_en||s.visual||'镜头').slice(0,24)}`,text:s.text_en||s.text_zh||'',translation:s.text_zh||'',visual:s.visual||'',displayType:s.display_type||'',tag:analysisTag(kind,s),level:s.selling_point_tier||'未分级',audience:s.audience||'',sellingPoint:s.selling_point||'',buyingPoint:s.buying_point||'',reason:s.reason||'来自即梦视频反解，待对照原片校对',selected:true};
  });
  const fingerprint=JSON.stringify({importPolicy:'review-tags-v2',url:video.url,analysis:a,raw:video.raw||''});const oldAnalysis=state.analyses[src.id];
  sourceIds.push(src.id);if(oldAnalysis?.importFingerprint===fingerprint)continue;
  if(oldAnalysis)state.analysisRecords[`${src.id}:v${src.rev}:a${oldAnalysis.rev}`]={...clone(oldAnalysis),sourceSnapshot:clone(src),savedAt:new Date().toISOString()};
  src.duration=duration;src.sourceKind='reverse';src.enabled=true;
  const analysis={projectSnapshot:captureLibraryOwner(state),ourProductSnapshot:ownProductSnapshot(state.product),importedAt:new Date().toISOString(),origin:'reverse',importWarnings:clone(video.importWarnings||[]),raw:video.raw||JSON.stringify(a,null,2),rev:(oldAnalysis?.rev||0)+1,product:a.product||src.title||'',category:a.category||src.selectedContext?.['三级品类']||'',scriptType:a.script_type||'',language:a.language||'',dna:a.dna||'',notes:a.notes||'',segments,originalStructured:clone(a),importFingerprint:fingerprint};
  state.analyses[src.id]=analysis;const analysisRef=`${src.id}:v${src.rev}:a${analysis.rev}`;state.analysisRecords[analysisRef]={...clone(analysis),sourceSnapshot:clone(src),savedAt:new Date().toISOString()};
  const currentKeys=new Map(segments.map(s=>[s.key,s.kind]));
  for(const old of state.library)if(old.sourceId===src.id&&old.sourceRev===src.rev&&!old.superseded&&currentKeys.get(old.segmentKey)!==old.kind){
   old.superseded=true;old.confirmed=false;old.adapted=false;old.rev++;old.supersededBy=analysisRef;
  }
  for(const segment of segments){
   const old=state.library.find(x=>x.sourceId===src.id&&x.sourceRev===src.rev&&x.segmentKey===segment.key&&!x.superseded&&x.kind===segment.kind);
   if(old){Object.assign(old,clone(segment),{segmentKey:segment.key,analysisRef,analysisRev:analysis.rev,sourceSnapshot:clone(src),confirmed:false,adapted:false,rev:old.rev+1});updated++;continue;}
   const id=segment.kind+String(Math.max(0,...state.library.filter(x=>x.kind===segment.kind).map(x=>Number(x.id.slice(1))||0))+1).padStart(2,'0');
   state.library.push({...clone(segment),id,rev:1,segmentKey:segment.key,sourceId:src.id,sourceRev:src.rev,analysisRev:analysis.rev,analysisRef,origin:'reverse',confirmed:false,adapted:false,factId:'',adaptedText:'',adaptedVisual:'',sourceSnapshot:clone(src)});added++;
  }
  for(const recipe of state.recipes||[])if(recipe.parts?.some(p=>p.asset.sourceId===src.id))recipe.checks=[];
 }
 return {state,sourceIds:[...new Set(sourceIds)],added,updated};
}
