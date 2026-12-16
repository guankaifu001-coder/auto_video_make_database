import {installShotGeneration} from './shot-generation-ui.mjs?v=20261216-folder-1';
import {assessmentRepairPrompt,checkAssessmentRepair} from './assessment-repair.mjs?v=20261211-assessment-repair-1';
import {recipeConnectionIssues} from './selling-match.mjs?v=20261210-user-flow-1';
import {categoryRecipes,recipeCategoryIssues} from './library-category.mjs?v=20261209-studio-1';
import {adaptationContext,adaptationPrompt,parseAssessment,assessmentIssues,approveAssessment,reviewFingerprint,SCORE_PARTS,planPayload,canonical,mixSelectionFingerprint} from './segment-flow.mjs?v=20261211-assessment-repair-1';
import {referenceInputIssues,refreshRecipeInputs,matchReturnedFile,productionNext,selectedClip,clipTrimIssue} from './operator-flow.mjs?v=20261210-user-flow-1';
import {request,upload,base,submit,saveCurrentSolution} from './workflow-ui.mjs?v=20261216-folder-1';
import {storeFile,loadFile,removeStoredFile} from './storage.mjs?v=20261209-operator-1';
export {renderAssessment,renderProduction} from './production-views.mjs?v=20261216-folder-1';
let h,importTimer,batchBusy=false;
const state=()=>h.getState(),active=()=>h.active();
function context(){if(!active())throw Error('请先选择参考组合');return adaptationContext(active(),state().product);}
function refresh(){h.persist();h.render();}
function intake(){const r=active(),s=state();if(!r)return ['请先选择参考组合'];const issues=recipeCategoryIssues(r,s.product,[...s.sources||[],...s.referenceSources||[]],s.analysisRecords||{});
 if(r.productRev!==s.product.rev)issues.push('商品资料已更新，请点击“重新复制评估任务”获取当前资料');
 if(r.parts.some(p=>!Number.isFinite(Number(p.duration))||Number(p.duration)<=0)||!Number.isFinite(r.parts.reduce((v,p)=>v+Number(p.duration),0)))issues.push('请为每个镜头设置有效的正数时长');
 issues.push(...referenceInputIssues(r,s.library,[...s.sources||[],...s.referenceSources||[]]),...recipeConnectionIssues(r,s));
 return [...new Set(issues)];
}
function prepareInputs(){const r=active();if(!r)throw Error('请先选择参考组合');const changed=refreshRecipeInputs(r,state().product,state().library);if(changed){r.productionRequest=null;r.mixContinuity=false;h.persist();}const issues=intake();if(issues.length)throw Error(issues[0]);return context();}
function currentValid(){const r=active(),c=context(),issues=[...intake(),...assessmentIssues(r?.assessment,c,true)];if(issues.length)throw Error(issues[0]);return {r,c};}
function readyPlan(){const {r,c}=currentValid();if(!r.segmentPlan||canonical(r.segmentPlan.context)!==canonical(c)||r.planFingerprint!==reviewFingerprint(r.assessment))throw Error('当前剧本尚未准备片段，请先确认剧本');return r;}
function invalidate(a,row){if(row)row.reviewed=false;else a.rows.forEach(x=>x.reviewed=false);a.approved=false;const r=active();r.mixContinuity=false;const box=document.querySelector('[data-prod-review-all]');if(box)box.checked=false;const status=document.querySelector('.production-state');if(status){status.textContent='有内容修改，需重新确认';status.classList.remove('ok');}}
async function reloadPlan(r=active()){if(!r?.segmentPlan)throw Error('先确认剧本，系统将自动准备片段');r.segmentPlan=(await request('/api/segment-plans/'+r.segmentPlan.id)).plan;}
async function registerPlan(){const {r,c}=currentValid();if(r.segmentPlan&&canonical(r.segmentPlan.context)===canonical(c)&&r.planFingerprint===reviewFingerprint(r.assessment))return r.segmentPlan;
 const health=await request('/api/health');if(health.durationPolicy!=='from-reviewed-segments'||health.workerProtocol!==4)throw Error('后台仍在运行旧版，请先重启工作台后台服务，再刷新页面；已有剧本和视频保留。');
 const fingerprint=reviewFingerprint(r.assessment),payload=planPayload(r.assessment,c);const plan=(await request('/api/segment-plans',{method:'POST',body:JSON.stringify(payload)})).plan;
 if(active()?.id!==r.id||canonical(context())!==canonical(c)||reviewFingerprint(r.assessment)!==fingerprint)throw Error('准备片段时内容发生变化，已保留归档，请重新确认当前稿');
 const changed=r.segmentPlan?.id!==plan.id;r.segmentPlan=plan;r.planFingerprint=fingerprint;if(changed){r.mixOrder=plan.segments.map(x=>x.id);r.mixContinuity=false;r.productionFocus=productionNext(plan,r.mixSelection||{}).segmentId;}h.persist();return plan;
}
function preserveAssessment(r){if(r.assessment){r.assessmentHistory||=[];r.assessmentHistory.push({savedAt:new Date().toISOString(),assessment:structuredClone(r.assessment)});}}
function importAssessment(raw,{quiet=false}={}){const r=active();if(!r)return false;
 try{const errors=intake();if(errors.length)throw Error(errors[0]);const c=context();if(r.productionRequest&&canonical(r.productionRequest)!==canonical(c))throw Error('商品或组合已改变，请重新复制当前评估任务');if(raw===r.lastParsedAssessmentRaw)return true;
 const a=parseAssessment(raw,c);preserveAssessment(r);r.productionPaste=raw;r.assessment=a;r.lastParsedAssessmentRaw=raw;r.productionImportError='';r.mixContinuity=false;refresh();h.toast('已自动回填适配结果，请审阅内容');return true;
 }catch(e){r.productionImportError=e.message;h.persist();const msg=document.querySelector('[data-prod-import-message]');if(msg)msg.textContent=e.message+' 原稿已保留。';const repair=document.querySelector('.assessment-format-repair');if(repair)repair.hidden=false;if(!quiet)h.toast(e.message);return false;}
}
function download(name,body,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([body],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function openJimeng(){window.open('https://jimeng.jianying.com/ai-tool/generate','_blank','noopener');}
async function uploadForSegment(file,sid,r){const planId=r.segmentPlan.id;if(!file.type.startsWith('video/'))throw Error('请选择视频文件');const media=await upload(file);const clip=(await request('/api/segments/'+sid+'/versions',{method:'POST',body:JSON.stringify({mediaId:media.id})})).clip;
 if(r.segmentPlan?.id===planId){await reloadPlan(r);r.mixSelection||={};r.mixSelection[sid]={clipId:clip.id,inPoint:0};r.mixContinuity=false;r.productionFocus=sid;}return {media,clip};}
async function stageBatch(files){const r=readyPlan();r.pendingClipReturns||=[];const planId=r.segmentPlan.id;let added=0;
 for(const file of files){if(!file.type.startsWith('video/'))throw Error(file.name+'不是视频文件');if(file.size>200*1024*1024)throw Error(file.name+'超过200MB');}
 for(const file of files){if(!file.type.startsWith('video/'))throw Error(file.name+'不是视频文件');if(file.size>200*1024*1024)throw Error(file.name+'超过200MB');const key='return-'+cryptoId();await storeFile(key,file);r.pendingClipReturns.push({id:cryptoId(),planId,fileKey:key,name:file.name,size:file.size,segmentId:matchReturnedFile(file.name,r.segmentPlan.segments,r.segmentPlan.context.product),status:'pending'});added++;}
 refresh();h.toast('已暂存'+added+'个视频，请确认文件对应镜头后批量回传');}
function cryptoId(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);}
async function uploadBatch(){if(batchBusy)throw Error('正在回传，请稍候');const r=readyPlan(),planId=r.segmentPlan.id,items=(r.pendingClipReturns||[]).filter(x=>x.planId===planId&&!['uploaded','discarded'].includes(x.status));
 if(!items.length)throw Error('没有待回传文件');const ids=new Set(r.segmentPlan.segments.map(s=>s.id));if(items.some(x=>!ids.has(x.segmentId)))throw Error('有文件未指定镜头，请先选择归属；系统不按文件顺序猜');batchBusy=true;
 try{for(const item of items){if(r.segmentPlan.id!==planId||active()?.id!==r.id)throw Error('当前方案已切换，未回传项保留，可稍后继续');try{item.status='uploading';item.error='';refresh();const file=await loadFile(item.fileKey);if(!file)throw Error('本机暂存文件缺失，请重新选择原视频');const {media,clip}=await uploadForSegment(file,item.segmentId,r);item.status='uploaded';item.serverMedia=media;item.clipId=clip.id;const storedKey=item.fileKey;item.fileKey=null;item.error='';try{await removeStoredFile(storedKey);}catch{}}catch(e){item.status='failed';item.error=e.message;}h.persist();}
 r.productionFocus=productionNext(r.segmentPlan,r.mixSelection||{}).segmentId||r.productionFocus;refresh();const failed=items.filter(x=>x.status==='failed').length;h.toast(failed?'部分回传未完成，错误已保留，可重试失败项':'文件已自动归档，请逐段播放确认');
 }finally{batchBusy=false;}
}
function rowChanged(el,row,a){invalidate(a,row);const root=el.closest('[data-row]');const box=root?.querySelector('[data-prod-reviewed]');if(box)box.checked=false;const text=root?.querySelector('[data-row-copy]'),visual=root?.querySelector('[data-row-visual]');if(text)text.textContent=row.text||'本段无口播';if(visual)visual.textContent=row.visual;const score=root?.querySelector('[data-score-total]');if(score)score.textContent=SCORE_PARTS.reduce((n,[k])=>n+(Number(row.scores[k].value)||0),0)+'/100 · 待重新确认';}
export function installProduction(options){h=options;installShotGeneration({getState:state,persist:h.persist,toast:h.toast});
 document.addEventListener('input',e=>{const el=e.target,r=active();if(!r)return;
 if(el.matches('[data-assess-repair]')){r.assessmentRepairCandidate=el.value;r.assessmentRepairError='';h.persist();return;}
 if(el.matches('[data-prod-paste]')){r.productionPaste=el.value;r.productionImportError='';const msg=document.querySelector('[data-prod-import-message]');if(msg)msg.textContent='';const repair=document.querySelector('.assessment-format-repair');if(repair)repair.hidden=true;h.persist();clearTimeout(importTimer);const rid=r.id,text=el.value;if(text.trim().endsWith('}')||text.trim().endsWith('```'))importTimer=setTimeout(()=>{if(active()?.id===rid)importAssessment(text,{quiet:true});},650);return;}
 const a=r.assessment;if(el.matches('[data-prod-style]')&&a){a.style=el.value;invalidate(a);document.querySelectorAll('[data-prod-reviewed]').forEach(x=>x.checked=false);h.persist();return;}
 if(el.matches('[data-prod-field]')&&a){const row=a.rows[Number(el.dataset.index)],field=el.dataset.prodField;if(field==='factIds')row[field]=el.value.split(/[,，\s]+/).filter(Boolean);else if(['blockers','risks'].includes(field))row[field]=el.value.split('\n').map(x=>x.trim()).filter(Boolean);else if(field.startsWith('score-'))row.scores[field.slice(6)].value=el.value===''?NaN:Number(el.value);else if(field.startsWith('reason-'))row.scores[field.slice(7)].reason=el.value;else row[field]=el.value;if(field!=='reviewNote')rowChanged(el,row,a);h.persist();}
 });
 document.addEventListener('change',async e=>{const el=e.target,r=active();try{
 if(el.matches('[data-prod-recipe]')){h.selectRecipe(el.value);h.render();return;}if(!r)return;
 if(el.matches('[data-prod-paste]')&&el.value.trim())importAssessment(el.value,{quiet:true});
 if(el.matches('[data-prod-assessment-file]')){const file=el.files[0];if(file){if(file.size>1024*1024)throw Error('结果文件过大，请导入文本分析结果');r.productionPaste=await file.text();importAssessment(r.productionPaste);}el.value='';}
 if(el.matches('[data-prod-fact]')){const a=r.assessment,row=a.rows[Number(el.dataset.prodFact)];row.factIds=row.factIds.filter(x=>x!==el.value);if(el.checked)row.factIds.push(el.value);rowChanged(el,row,a);h.persist();}
 if(el.matches('[data-prod-review-all]')){r.assessment.rows.forEach(x=>x.reviewed=el.checked);r.assessment.approved=false;refresh();}
 if(el.matches('[data-prod-reviewed]')){r.assessment.rows[Number(el.dataset.prodReviewed)].reviewed=el.checked;r.assessment.approved=false;refresh();}
 if(el.matches('[data-prod-version]')){const sid=el.dataset.prodVersion;r.mixSelection||={};r.mixSelection[sid]={clipId:el.value,inPoint:0};r.mixContinuity=false;refresh();}
 if(el.matches('[data-prod-in]')){const sid=el.dataset.prodIn,seg=r.segmentPlan.segments.find(s=>s.id===sid);r.mixSelection||={};r.mixSelection[sid]={clipId:selectedClip(seg,r.mixSelection)?.id,inPoint:Number(el.value)};r.mixContinuity=false;h.persist();}
 if(el.matches('[data-prod-audio]')){r.mixKeepAudio=el.checked;r.mixContinuity=false;h.persist();}
 if(el.matches('[data-prod-captions]')){r.mixCaptions=el.checked;r.mixContinuity=false;h.persist();}
 if(el.matches('[data-prod-continuity]')){r.mixContinuity=el.checked;h.persist();}
 if(el.matches('[data-prod-pending]')){const item=r.pendingClipReturns.find(x=>x.id===el.dataset.prodPending);if(item&&!['uploaded','uploading'].includes(item.status)){item.segmentId=el.value;item.error='';item.status='pending';h.persist();}}
 if(el.matches('[data-prod-batch]')){const files=[...el.files];el.value='';if(files.length)await stageBatch(files);}
 if(el.matches('[data-prod-upload]')){const file=el.files[0];if(!file)return;readyPlan();el.disabled=true;h.toast('正在回传并读取实际视频信息…');await uploadForSegment(file,el.dataset.prodUpload,r);refresh();h.toast('已归档，播放确认后继续下一镜头');}
 }catch(err){h.toast(err.message);if(el.matches('[data-prod-upload]'))el.disabled=false;}});
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-prod]');if(!b)return;const act=b.dataset.prod,id=b.dataset.id;b.disabled=true;try{const r=active();
 if(act==='assessment'){h.navigate(4);return;}if(act==='tasks'){h.tasks();return;}
 if(act==='production'){if(!assessmentIssues(r?.assessment,context(),true).length)await registerPlan();h.navigate(5);return;}
 if(act==='copy-assess'||act==='copy-assess-open'){const c=prepareInputs();r.productionRequest=c;h.persist();if(act==='copy-assess-open')openJimeng();await h.copy(adaptationPrompt(c));}
 if(act==='manual'){const c=prepareInputs();preserveAssessment(r);r.productionRequest=c;const d={requestId:c.requestId,productKey:c.productKey,productRev:c.productRev,rows:c.parts.map(p=>({assetId:p.assetId,title:p.title||p.assetId,text:'',visual:'',factIds:[],scores:Object.fromEntries(SCORE_PARTS.map(([k])=>[k,{value:0,reason:'人工待评估，请填写依据'}])),blockers:[],risks:[]}))};r.assessment=parseAssessment(JSON.stringify(d),c);r.lastParsedAssessmentRaw=null;refresh();}
 if(act==='repair-assess-copy'){const raw=r.productionPaste||'';r.assessmentRepairOriginal=raw;r.assessmentRepairContext=context();await h.copy(assessmentRepairPrompt(raw,r.productionImportError||'JSON未通过校验',r.assessmentRepairContext));h.persist();}
 if(act==='download-assess-original')download('适配返回-原稿-'+r.id+'.txt',r.productionPaste||'','text/plain');
 if(act==='apply-assess-repair'){const original=r.assessmentRepairOriginal||r.productionPaste||'',candidate=r.assessmentRepairCandidate||'',c=context();try{if(r.assessmentRepairContext&&canonical(c)!==canonical(r.assessmentRepairContext))throw Error('修复期间商品或脚本已改变，请重新复制当前任务');checkAssessmentRepair(original,candidate,c);r.assessmentRepairHistory||=[];r.assessmentRepairHistory.push({original,candidate,at:new Date().toISOString()});if(!importAssessment(candidate))throw Error(r.productionImportError);h.toast('格式修正版已回填，原始错误返回已留档；仍需人工审阅');}catch(err){r.assessmentRepairError=err.message;h.persist();const msg=document.querySelector('[data-assess-repair-status]');if(msg)msg.textContent=err.message;throw err;}}
 if(act==='parse-assess')importAssessment(r.productionPaste||'');
 if(act==='approve'){const errors=intake();if(errors.length)throw Error(errors[0]);approveAssessment(r.assessment,context());h.persist();h.toast('剧本已确认，正在自动准备片段…');await registerPlan();h.navigate(5);h.toast('片段已准备好，按下一待办生成即可');}
 if(act==='register'){await registerPlan();refresh();}
 if(act==='reload-plan'){await reloadPlan(r);refresh();}
 if(act==='list-plans'){r.archivedPlans=(await request('/api/segment-plans?productKey='+encodeURIComponent(context().productKey))).plans;refresh();}
 if(act==='copy-segment'||act==='copy-segment-open'){readyPlan();const seg=r.segmentPlan.segments.find(s=>s.id===id);if(!seg)throw Error('当前片段不存在，请刷新');if(act==='copy-segment-open')openJimeng();await h.copy(seg.prompt);}
 if(act==='focus-segment'){r.productionFocus=id;refresh();}
 if(act==='focus-next'){const next=productionNext(r.segmentPlan,r.mixSelection||{});if(next.segmentId)r.productionFocus=next.segmentId;refresh();if(next.action==='mix')document.querySelector('.operator-mix')?.scrollIntoView({behavior:'smooth',block:'start'});}
 if(act==='discard-return'){const item=r.pendingClipReturns.find(x=>x.id===id);if(item?.status!=='uploading')item.status='discarded';refresh();}
 if(act==='upload-batch')await uploadBatch();
 if(act==='save-solution'){const project=await saveCurrentSolution();h.toast('方案已保存：商品、素材、匹配、脚本与视频版本可一起恢复');return;}
 if(act==='export-final'){readyPlan();download('最终剧本-'+r.segmentPlan.id.slice(0,8)+'.json',JSON.stringify({plan:r.segmentPlan,assessment:r.assessment},null,2));}
 if(act==='review-clip'||act==='unreview-clip'){readyPlan();if(act==='review-clip'){const seg=r.segmentPlan.segments.find(s=>s.versions.some(v=>v.id===id));const clip=seg?.versions.find(v=>v.id===id),issue=clipTrimIssue(seg,clip,r.mixSelection?.[seg?.id]?.inPoint??0);if(issue)throw Error(issue);}const note=document.querySelector(`[data-prod-clip-note="${id}"]`)?.value?.trim()||'人工确认：已播放并核对本版本的商品外观、机构动作、文案与声音，可用于当前方案。';await request('/api/clips/'+id+'/review',{method:'POST',body:JSON.stringify({reviewed:act==='review-clip',note})});await reloadPlan(r);r.mixContinuity=false;if(act==='review-clip'){const next=productionNext(r.segmentPlan,r.mixSelection||{});r.productionFocus=next.segmentId||r.productionFocus;}refresh();}
 if(act==='move-up'||act==='move-down'){readyPlan();const order=r.mixOrder||r.segmentPlan.segments.map(s=>s.id),i=order.indexOf(id),j=i+(act==='move-up'?-1:1);if(i>0&&i<order.length-1&&j>0&&j<order.length-1)[order[i],order[j]]=[order[j],order[i]];r.mixOrder=order;r.mixContinuity=false;refresh();}
 if(act==='mix'){readyPlan();if(!r.mixContinuity)throw Error('先预览片段，再确认下方的衔接检查');const order=r.mixOrder||r.segmentPlan.segments.map(s=>s.id);const rows=order.map(sid=>{const seg=r.segmentPlan.segments.find(s=>s.id===sid),clip=selectedClip(seg,r.mixSelection||{}),inPoint=r.mixSelection?.[sid]?.inPoint??0;if(!clip?.reviewed)throw Error(seg.code+'需要先播放确认');if(Number(inPoint)+seg.duration>clip.metadata.duration+.04)throw Error(seg.code+'视频长度不足或裁剪越界');return {segmentId:sid,clipId:clip.id,in:Number(inPoint),duration:seg.duration};});await submit('mix',{recipeId:r.id,planId:r.segmentPlan.id,productKey:context().productKey,rows,keepAudio:!!r.mixKeepAudio,captions:!!r.mixCaptions},{auto:true});}
 if(act==='download-srt'){if(!r.mixResult?.subtitleUrl)throw Error('暂无字幕');window.open(base()+r.mixResult.subtitleUrl+'?download=1','_blank');}
 }catch(err){h.toast(err.message);}finally{if(b.isConnected)b.disabled=false;}});
}
export function acceptMixJob(job){const r=state().recipes.find(x=>x.id===job.payload.recipeId);if(!r)throw Error('原方案不在本机，结果保存在制作任务中');if(r.segmentPlan?.id!==job.payload.planId||canonical(r.segmentPlan.context)!==canonical(adaptationContext(r,state().product)))throw Error('当前方案已改变，结果保存在任务中，未覆盖');r.mixResult={...job.result,jobId:job.id,selectionKey:mixSelectionFingerprint({planId:job.payload.planId,rows:job.payload.rows,keepAudio:!!job.payload.keepAudio,captions:!!job.payload.captions})};h.persist();if(active()?.id===r.id)h.render();h.toast('成片已完成，可以预览和下载');}
