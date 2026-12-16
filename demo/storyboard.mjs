import {reviewDraft} from './script-review.mjs';
import {captionCues} from './speech-timing.mjs';
import {factForScript} from './storyboard-facts.mjs';
import {applySequence,compileAgentFlow,flowGraph} from './content-flow.mjs';
import {creationContext,approvalFingerprint,readScriptReturn,packageIssues} from './generation-package.mjs?v=20261211-segment-script-1';
import {categoryLibrary} from './library-category.mjs?v=20261209-studio-1';
import {splitShot} from './shot-production.mjs';

export const roles={H:'钩子',S:'卖点',C:'收尾'};
export const defaultStyle='自然生活纪实，同一空间与主体，柔和侧光，暖中性色，平稳运镜，亲切口吻';
export const languages={'en-GB':'英语 · 英国','fr-FR':'法语','de-DE':'德语','es-ES':'西班牙语','it-IT':'意大利语','zh-CN':'中文'};
export const running=c=>['running','queued'].includes(c.rewriteJob?.status);
export const roundTime=n=>Math.round(n*1000)/1000;
export const seconds=shots=>roundTime(shots.reduce((t,r)=>t+Number(r.duration||0),0));
export const speech=shots=>shots.map(r=>r.text?.trim()).filter(Boolean).join(' ');
export const uniq=a=>[...new Set(a)];
export function referencesFor(s){
 const c=s.canvasCreation;
 const scoped=categoryLibrary(s.library||[],s.product,[...s.sources||[],...s.referenceSources||[]],s.analysisRecords||{});
 const ids=new Set([...scoped.map(r=>r.id),...c.referenceIds||[],...(c.segmentMatches||[]).map(r=>r.referenceId)]);
 return (s.library||[]).filter(a=>ids.has(a.id)&&roles[a.kind]&&!a.superseded&&!['own','demo'].includes(a.origin));
}
export function scriptStatus(s){
 const c=s.canvasCreation,requestId=creationContext(s).requestId,shots=c.shots||[];
 const result=c.rewriteResult,job=c.rewriteJob;
 const pending=!!(result?.raw && job&&result.jobId===job.id&&!job.applied&&result.requestId===requestId);
 const stale=!!(shots.length&&(c.sequenceEdited||c.scriptRequestId&&c.scriptRequestId!==requestId));
 return {pending,stale,approved:!!(shots.length&&!stale&&c.approvedHash===approvalFingerprint(s)),active:running(c),requestId};
}
export function takeResult(s){
 const c=s.canvasCreation;
 if(!scriptStatus(s).pending)throw Error('当前编排没有可载入的新稿，请检查商品、卖点和镜头版本。');
 const before=c.shots?.length?{at:new Date().toISOString(),shots:structuredClone(c.shots),requestId:c.scriptRequestId}:null;
 const review=reviewDraft(creationContext(s),c.rewriteResult.raw);
 const data=JSON.parse(c.rewriteResult.raw);
 readScriptReturn(s,JSON.stringify({...data,shots:review.shots}));
 c.rewriteJob.reviewNotes=review.notes;
 if(before)(c.scriptHistory||=[]).push(before);
 c.rewriteJob.applied=true;
 c.scriptPaste=c.rewriteResult.raw;
 c.scriptOrigin='product_attribute_agent';
}
export function planningRows(s){
 const c=s.canvasCreation;
 if(!c.sequenceEdited&&c.flowGraph?.inputLinks?.length){
  try{return compileAgentFlow(s).rows;}catch{}
 }
 return structuredClone(c.segmentMatches||[]);
}
export function editPlan(s){
 const c=s.canvasCreation,rows=planningRows(s);
 return {rows,visualMode:c.visualMode||((c.imageIds?.length||0)<=1?'still':'scene'),displayName:c.displayName||s.product.name,factSelections:structuredClone(c.factSelections||{}),styleBrief:c.styleBrief||defaultStyle,language:c.language||'en-GB',
  targetDuration:c.targetDuration>=30&&c.targetDuration<=50?c.targetDuration:40,goal:c.goal||'',audience:c.audience||'',scenario:c.scenario||'',
  verified:(s.product.facts||[]).filter(f=>f.verified).map(f=>f.id),
  confirmed:referencesFor(s).filter(a=>a.confirmed).map(a=>a.id)};
}
export function planIssues(s,d){
 const errors=[],refs=referencesFor(s).concat(d.imports||[]),ids=new Set(),facts=new Set(s.product.facts?.map(f=>f.id)||[]);
 const types=d.rows.map(r=>refs.find(a=>a.id===r.referenceId)?.kind);
 if(!s.product.asin&&!s.product.sku)errors.push('先选择我方商品');
 if(!/^H?S+C?$/.test(types.join('')))errors.push('至少一个卖点，钩子和收尾可选且须在首尾');
 if(d.targetDuration!==''&&(!Number.isInteger(+d.targetDuration)|| +d.targetDuration<30||+d.targetDuration>50))errors.push('新稿时长请填 30–50 的整数，默认 40 秒');
 if(d.rows.length>20)errors.push('制作计划一次最多支持 20 段，请合并部分镜头的卖点');
 if(!d.styleBrief.trim())errors.push('请填写全片统一风格');
 const covered=new Set(),pendingFacts=new Set();
 d.rows.forEach((row,i)=>{
  const name='镜头 '+(i+1)+' · ',id=row.referenceId;
  if(!types[i])errors.push(name+'参考已失效，请重新选择');
  if(ids.has(id))errors.push(name+'同一参考片段已使用，请选另一段');
  ids.add(id);
  if(!d.confirmed.includes(id))errors.push(name+'请核对参考原片');
  if(types[i]==='S'&&!row.factIds.length)errors.push(name+'请勾选我方卖点');
  for(const fid of row.factIds){
   if(!facts.has(fid)||!d.verified.includes(fid)){
    if(!pendingFacts.has(fid))errors.push(name+fid+' 商品依据待核实');
    pendingFacts.add(fid);
   }
   const f=s.product.facts.find(a=>a.id===fid);
   if(f&&!factForScript(f,d).text?.trim())errors.push(name+fid+' 摘选已失效，请重新选择商品原文');
   if(types[i]==='S')covered.add(fid);
  }
  if(!row.imageIds.length||row.imageIds.some(x=>!s.product.images?.[Number(x.slice(3))-1]))errors.push(name+'请选择有效的我方配图');
 });
 for(const id of uniq(d.rows.flatMap(r=>r.factIds)))if(!covered.has(id))errors.push(id+' 还需连接到至少一个卖点镜头');
 return uniq(errors);
}
// Prepare on a copy. A failed validation must leave the live graph and its review intact.
export function confirmedPlan(d){
 return {...d,confirmed:uniq([...d.confirmed,...d.rows.map(r=>r.referenceId)]),
  verified:uniq([...d.verified,...d.rows.flatMap(r=>r.factIds)])};
}
export function commitPlan(s,d){
 const issues=planIssues(s,d);
 if(issues.length)throw Error(issues[0]);
 const original=s.canvasCreation;
 if(running(original))throw Error('当前任务还在进行，请等返回后再修改编排');
 const c={...original,flowGraph:structuredClone(original.flowGraph),segmentMatches:structuredClone(d.rows)};
 const additions=(d.imports||[]).filter(a=>d.rows.some(r=>r.referenceId===a.id)&&!s.library.some(t=>t.id===a.id));
 const state={...s,canvasCreation:c,library:[...s.library,...additions]};
 if(d.proposal||c.autoProposal){
  const p=d.proposal||c.autoProposal;
  const matches=p.matches.filter(m=>d.rows.some(r=>r.referenceId===m.referenceId&&r.factIds.includes(m.factId)));
  c.autoProposal={...p,matches,candidateIds:uniq(d.rows.flatMap(r=>r.factIds)),version:2,createdAt:new Date().toISOString(),warnings:[]};
 }
 const changedOrder=original.sequenceEdited||JSON.stringify(d.rows.map(r=>[r.referenceId,r.factIds]))!==JSON.stringify(planningRows(s).map(r=>[r.referenceId,r.factIds]));
 if(changedOrder||!c.flowGraph?.inputLinks?.length)applySequence(state);
 else {
  const g=flowGraph(state);
  if(!g.steps.includes('script'))throw Error('请先将产品替换 Agent 加入画布');
  compileAgentFlow(state,{apply:true});
 }
 delete c.sequenceEdited;
 c.imageIds=uniq(d.rows.flatMap(r=>r.imageIds));
 c.factSelections=Object.fromEntries(Object.entries(d.factSelections||{}).filter(([id])=>c.factIds.includes(id)));
 for(const key of ['language','goal','audience','scenario','styleBrief'])c[key]=d[key].trim();
 c.adaptationVersion=2;c.visualMode=d.visualMode;
 c.displayName=d.displayName.trim()||s.product.name;
 c.targetDuration=d.targetDuration===''?40:Number(d.targetDuration);c.durationPolicy='30-50';
 let factChange=false;
 for(const f of s.product.facts||[]){
  if(!c.factIds.includes(f.id))continue;
  const value=d.verified.includes(f.id);
  if(value!==!!f.verified){f.verified=value;factChange=true;}
 }
 if(factChange)s.product.rev=(s.product.rev||0)+1;
 for(const a of state.library||[]){
  if(!c.referenceIds.includes(a.id))continue;
  const value=d.confirmed.includes(a.id);
  if(value!==!!a.confirmed){a.confirmed=value;a.rev=(a.rev||0)+1;}
 }
 if(original.scriptRequestId!==creationContext(state).requestId||factChange){
  c.approvedHash=null;c.matchConfirmation=null;
 }
 if(additions.length)s.library=state.library;
 Object.assign(original,c);
 delete original.sequenceEdited;
}
export function reviewIssues(s){
 const info=scriptStatus(s);
 if(info.stale)return ['商品、编排或风格有变化，旧稿已保留，请按当前编排重新生成。'];
 return packageIssues(s,{review:false});
}
export function clipRows(shots){
 let t=0;
 return shots.flatMap((shot,i)=>splitShot(shot).map(part=>{
  const start=t;t=roundTime(t+part.duration);
  return {...part,sourceIndex:i,start,end:t};
 }));
}
const stamp=sec=>{
 const ms=Math.round(sec*1000);
 return new Date(ms).toISOString().slice(11,23).replace('.',',');
};
export function srt(shots){
 let n=0;
 return captionCues(clipRows(shots)).map(r=>
  (++n)+'\n'+stamp(r.start)+' --> '+stamp(r.end)+'\n'+r.text.trim().replace(/\s*\n+\s*/g,' ')+'\n'
 ).join('\n');
}
export function downloadText(name,text,type='text/plain'){
 const url=URL.createObjectURL(new Blob(['\ufeff',text],{type:type+';charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
