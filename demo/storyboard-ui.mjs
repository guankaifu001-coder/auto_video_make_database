import {HIGH_SCORE,rankFacts,focusedEvidence} from './reference-match.mjs';
import {buildBank,loadBank} from './reference-bank.mjs';
import {autoDraft,scorePlan} from './reference-suggestions.mjs';
import {confirmedPlan} from './storyboard.mjs';
import {openPicker} from './reference-match-ui.mjs?v=20261216-bank-1';
import {clipName,sceneSummary} from './reference-labels.mjs';
import {showWriter} from './codex-writer.mjs';
import {prepareScriptHandoff,importScriptHandoff} from './script-handoff.mjs';
import {readingWarnings,distributeSpeech,speechStats,captionCues} from './speech-timing.mjs';
import {clearResolvedTiming,fitDuration} from './script-review.mjs?v=20261214-approval-2';
import {factOptions,factForScript,applyFactSelection} from './storyboard-facts.mjs';
import {editPlan,commitPlan,planIssues,referencesFor,scriptStatus,takeResult,reviewIssues,roles,languages,seconds,speech,srt,downloadText,clipRows,uniq} from './storyboard.mjs';
import {scriptDocument} from './auto-reference-flow.mjs';
import {approveCreation,ownImages} from './generation-package.mjs?v=20261211-segment-script-1';
import {copyText} from './clipboard.mjs';
import {openMatching} from './grok-director.mjs';

const e=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const btn=(action,label,extra='')=>`<button type="button" data-sb="${action}" ${extra}>${e(label)}</button>`;
const picked=value=>value?'checked':'';
const option=(value,label,on)=>`<option value="${e(value)}" ${on?'selected':''}>${e(label)}</option>`;
const number=n=>String(n+1).padStart(2,'0');
const toggle=(a,id,value)=>value?uniq([...a,id]):a.filter(x=>x!==id);
const total=shots=>`${shots.length} 个镜头 · ${seconds(shots)} 秒`;
const main='class="sb-primary"';
import {scriptText} from './production-files.mjs';
export function installStoryboard(h){
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./storyboard.css?v=20261216-direct-1',import.meta.url);document.head.append(css);
 const external=document.createElement('dialog');
 external.id='script-exchange';document.body.append(external);
 const box=document.createElement('dialog');box.id='storyboard';box.setAttribute('aria-label','智能改编与审稿');document.body.append(box);
 const $=q=>box.querySelector(q);
 let state,owner,draft,mode,at,refs,dirty,notice,busy,approvalError;
 let scores=[],searching=false,libraryNotice='';
 const chosenScores=()=>scores.filter(m=>m.score>=HIGH_SCORE&&draft.rows.some(r=>r.referenceId===m.referenceId&&r.factIds.includes(m.factId)));
 const firstPending=()=>{
  const pending=r=>!draft.confirmed.includes(r.referenceId)||!r.imageIds.length||r.factIds.some(id=>!draft.verified.includes(id));
  const top=chosenScores().find(m=>draft.rows.some(r=>r.referenceId===m.referenceId&&pending(r)))||chosenScores()[0];
  return Math.max(0,draft.rows.findIndex(r=>top?r.referenceId===top.referenceId:pending(r)));
 };
 function installSuggested(result){
  draft.rows=result.rows;draft.proposal=result.proposal;draft.imports=[...draft.imports||[],...result.imports].filter(a=>result.rows.some(r=>r.referenceId===a.id));
  refs=refs.concat(result.imports);scores=scorePlan(state,draft,refs);at=firstPending();
 }
 async function searchLibrary(active,force=false){
  searching=true;libraryNotice='正在查找同类素材…';
  const snapshot=JSON.stringify(active);
  try{
   const data=await loadBank();
   if(active!==draft||owner!==h.getState().canvasCreation||!box.open||mode!=='plan')return;
   if(snapshot!==JSON.stringify(active)||document.querySelector('#reference-picker[open],.sb-photo-picker[open]')){
    libraryNotice='保留当前修改，可重新匹配。';return;
   }
   const index=buildBank(state,refs,data),result=autoDraft(state,draft,index,refs);
   if(result.rows.length&&(force||result.proposal.matches.some(m=>m.supplement)||!chosenScores().length)){
    installSuggested(result);if(force)formChanged();
   }
   const n=result.proposal.matches.filter(m=>m.supplement).length;
   libraryNotice=[n?'同类素材库补充 '+n+' 组':'',result.missing.length?result.missing.length+' 项未找到高分参考':'',
    data.missing.length?'部分来源暂不可用':''].filter(Boolean).join(' · ');
  }catch(err){if(draft===active)libraryNotice='同类库暂不可用，已保留当前编排。';}
  finally{if(draft===active){searching=false;if(box.open&&mode==='plan')render(true);}}
 }
 const ref=id=>refs.find(a=>a.id===id);
 const kind=r=>ref(r?.referenceId)?.kind;
 const formChanged=()=>{dirty=true;notice='';};
 const addRow=id=>({referenceId:id,imageIds:[...(owner.imageIds?.length?owner.imageIds:ownImages(state.product).slice(0,1).map(x=>x.id))],factIds:[],note:''});
 function orderRows(){
  const rank={H:0,S:1,C:2};
  draft.rows.sort((a,b)=>(rank[kind(a)]??3)-(rank[kind(b)]??3));
 }
 function show(next='plan',index=0){
  if(box.open)return;
  state=h.getState();owner=state.canvasCreation;refs=referencesFor(state);
  draft=editPlan(state);at=index;dirty=false;busy=false;notice='';approvalError=false;
  mode=next==='auto'?(scriptStatus(state).pending?'candidate':owner.shots.length?'script':'plan'):next;
  searching=false;libraryNotice='';
  const unchanged=owner.autoProposal?.version===1&&!owner.sequenceEdited&&draft.rows.every(r=>{
   const prior=owner.autoProposal.matches.filter(m=>m.referenceId===r.referenceId).map(m=>m.factId);
   return r.factIds.length===prior.length&&r.factIds.every(id=>prior.includes(id));
  })&&owner.autoProposal.matches.every(m=>draft.rows.some(r=>r.referenceId===m.referenceId));
  const fresh=mode==='plan'&&!scriptStatus(state).active&&!owner.shots?.length&&
    (!draft.rows.length||unchanged&&!draft.rows.some(r=>draft.confirmed.includes(r.referenceId)&&r.factIds.some(id=>draft.verified.includes(id))));
  scores=scorePlan(state,draft,refs);
  if(fresh){
   const result=autoDraft(state,draft,buildBank(state,refs),refs);
   if(result.rows.length)installSuggested(result);
   else if(unchanged)draft.rows=[];
   if(result.missing.length)searchLibrary(draft);
  }
  if(index===0&&mode==='plan')at=firstPending();
  if(!draft.rows.length&&mode==='plan'&&!searching&&!fresh){
   for(const k of ['S']){
    const found=refs.find(r=>r.kind===k&&r.confirmed)||refs.find(r=>r.kind===k);
    if(found)draft.rows.push(addRow(found.id));
   }
   dirty=!!draft.rows.length;
  }
  render();box.showModal();
  if(parent!==window)parent.postMessage({type:'meiying:storyboard-focus',open:true},location.origin);
  box.scrollIntoView({block:'nearest'});
 }
 function timeline(rows,planning){
  return `<div class="sb-list"><div class="sb-label">${planning?'镜头编排':'逐镜审阅'}<span>${rows.length} 镜</span></div>
   ${rows.map((r,i)=>{
    const a=planning?ref(r.referenceId):r,k=a?.kind;
    const photo=planning?ownImages(state.product).find(x=>x.id===r.imageIds[0]):null;
    const best=planning&&chosenScores().find(m=>m.referenceId===r.referenceId);
    return `<button data-sb="select" data-index="${i}" aria-current="${at===i}" class="sb-row">
     <span><i data-role="${k}">${number(i)}　${roles[k]||'失效'}</i><small>${planning?(draft.confirmed.includes(r.referenceId)?'已核对':'待核对'):e(r.duration)+' 秒'}</small></span>
     <b>${e(a?.title||'参考已失效')}</b><small>${e(r.factIds.join(' · ')||(k==='S'?'请选择我方卖点':'叙事结构'))}${best?`<em class="sb-score">${best.score} 分</em>`:''}</small>${planning?`<small class="sb-thumb">${photo?`<img alt="" src="${e(h.imageUrl(photo.url))}">`:''}${e(r.imageIds.join(' / ')||'待选照片')}</small>`:''}</button>`;
   }).join('')}
   ${planning?['H','S','C'].filter(k=>k==='S'||!rows.some(r=>kind(r)===k)).map(k=>btn('add','＋ 添加'+roles[k]+'镜头',`data-kind="${k}" class="sb-add"`)).join(''):''}</div>`;
 }
 function fields(){
  const langs={...languages};langs[draft.language]||=draft.language;
  return `<div class="sb-settings">
   <label>成片时长（30–50 秒）<input type="number" min="30" max="50" step="1" placeholder="默认 40" value="${e(draft.targetDuration)}" data-setting="targetDuration"></label>
   <label>口播与字幕<select data-setting="language">${Object.entries(langs).map(([k,v])=>option(k,v,k===draft.language)).join('')}</select></label>
   <label>出稿商品名 · 可删去未选参数<input data-setting="displayName" value="${e(draft.displayName)}"></label>
   <label>画面方式<select data-setting="visualMode">${option('still','原图运镜 · 保持主体静止',draft.visualMode==='still')}${option('scene','场景演绎 · 按已核实依据',draft.visualMode==='scene')}</select></label>
   <label>统一风格<input data-setting="styleBrief" value="${e(draft.styleBrief)}"></label></div>
   <details class="sb-brief"><summary>人群、场景与改写要求</summary>
   ${['audience','scenario','goal'].map((key,i)=>`<label>${['人群','场景','改写要求'][i]}<textarea rows="2" data-setting="${key}">${e(draft[key])}</textarea></label>`).join('')}</details>`;
 }
 function plan(){
  const r=draft.rows[at],a=ref(r?.referenceId),k=a?.kind;
  if(!r)return '<p>先勾选卖点并匹配当前视频或素材库中的同类参考。</p>';
  const url=a?.sourceSnapshot?.url||[...state.sources||[],...state.referenceSources||[]].find(src=>src.id===a?.sourceId)?.url;
  const used=new Set(draft.rows.map(row=>row.referenceId));
  const isS=k==='S',matches=scores.filter(m=>m.referenceId===a?.id);
  const ranked=rankFacts(state.product.facts||[],r,matches);
  const card=({fact:f,match:score,selected,high})=>{
   const verified=draft.verified.includes(f.id);
   const fragments=factOptions(f.text),chosen=draft.factSelections[f.id]?.value;
   return `<div class="sb-fact${high?' sb-high':''}"><label class="sb-check"><input type="checkbox" data-fact="${e(f.id)}" ${picked(selected)}><span>
    <b>${e(f.id)}${score?'　<em class="sb-score">'+(score.score==null?'手动指定':score.score+' 分')+'</em>':''}　${verified?'已核实':'待核实'}</b>${e(chosen||f.text)}</span></label>
    ${score?`<div class="sb-why"><b>${score.supplement?'同类库补充 · ':''}${e(score.method||'主题匹配')} · ${e(a.id)}</b>${e(score.reason)}</div>`:''}
    ${selected&&fragments.length>1?`<label class="sb-extract">本条可用依据 · 全片共用<select data-extract="${e(f.id)}">${option(f.text,'完整原文',!chosen)}${fragments.map(x=>option(x,x,x===chosen)).join('')}</select></label>`:''}
    ${selected&&(!verified||!f.verified)?`<label class="sb-check"><input type="checkbox" data-verify="${e(f.id)}" ${picked(verified)}>核实此依据（全片共用） · ${e(f.source||'商品资料')}</label>`:''}</div>`;
  };
  const images=ownImages(state.product);
  return `<div class="sb-line"><h3>${number(at)}　${roles[k]||'失效片段'}</h3><div>
   ${isS?btn('up','上移',kind(draft.rows[at-1])==='S'?'':'disabled')+btn('down','下移',kind(draft.rows[at+1])==='S'?'':'disabled'):''}${btn('remove','移除')}</div></div>
   <div class="sb-photo-link">${btn('photos','选图 · '+(r.imageIds.join(' / ')||'未选择'))} <small>查看大图，逐镜多选</small></div>
   <label>参考片段<select data-ref-select>${refs.filter(t=>t.kind===k&&(t.id===a.id||!used.has(t.id))).map(t=>option(t.id,clipName(t)+' · '+(t.start??'?')+' 秒起',a.id===t.id)).join('')}</select></label>
   <div class="sb-reference"><small>原片 ${e(a?.start)}–${e(a?.end)} 秒　${/^https?:\/\//.test(url)?`<a href="${e(url)}#t=${Number(a.start)||0},${Number(a.end)||0}" target="_blank" rel="noopener noreferrer">回看原片 ↗</a>`:''}</small>
   <p>${e(a?.translation||a&&sceneSummary(a)||'未提供画面说明')}</p>
   ${a?`<details><summary>查看原文和画面分析</summary><p>${e(a.text)}</p><p>${e(a.visual)}</p><p>${e(a.evidence||a.reason)}</p></details>`:''}
   <label class="sb-check"><input type="checkbox" data-confirm-ref ${picked(draft.confirmed.includes(r.referenceId))}>我已核对该参考片段</label></div>
   <h4>${isS?'本镜匹配卖点':'我方卖点'} <small>${isS?'按匹配度排序，可调整勾选':'可留空，仅借鉴叙事'}</small></h4>
   ${ranked.visible.map(card).join('')||(isS?'<p class="sb-muted">本镜暂无高分卖点，请手动选择或更换参考片段。</p>':'')}
   ${ranked.other.length?`<details class="sb-other"><summary>其他商品依据 · ${ranked.other.length} 项</summary>${ranked.other.map(card).join('')}</details>`:''}
   <h4>镜头配图 · 已选 ${r.imageIds.length} / ${images.length}</h4><small class="sb-muted">可多选，取消勾选可移除。每个视频片段使用一张首帧。</small><div class="sb-images">${images.map(img=>`<label><img loading="lazy" src="${e(h.imageUrl(img.url))}" alt="${img.id}"><span><input type="checkbox" data-img="${img.id}" ${picked(r.imageIds.includes(img.id))}>${img.id}</span></label>`).join('')||'请先上传产品图'}</div>
   <label>本镜改写要求<textarea rows="3" data-note>${e(r.note)}</textarea></label>`;
 }
 function shotsNow(){
  return mode==='candidate'?JSON.parse(owner.rewriteResult.raw).shots:owner.shots;
 }
 function editor(rows){
  const r=rows[at],lock=mode==='candidate'||scriptStatus(state).stale?'readonly':'';
  if(!r)return '<p>暂无脚本，先在编排页选择参考和我方卖点。</p>';
  const start=seconds(rows.slice(0,at));
  const bound=r.factIds.map(id=>state.product.facts.find(f=>f.id===id)).filter(Boolean).map(f=>factForScript(f,owner).text);
  const images=ownImages(state.product).filter(i=>r.imageIds.includes(i.id));
  return `<div class="sb-line"><h3>${number(at)}　${roles[r.kind]} · ${start}–${seconds(rows.slice(0,at+1))} 秒</h3>
   ${lock?'':btn('store','存入'+roles[r.kind]+'库')}</div>
   <div class="sb-shotspec"><label>镜头标题<input data-edit="title" value="${e(r.title)}" ${lock}></label>
   <label>时长（秒）<input data-edit="duration" type="number" min="0.1" step="0.1" value="${e(r.duration)}" ${lock}></label></div>
   <label>口播与字幕<textarea data-edit="text" rows="3" ${lock}>${e(r.text)}</textarea></label>
   <label>情绪与触发原因<input data-edit="emotion" value="${e(r.emotion)}" ${lock}></label>
   <label>画面提示词 · 场景、主体、动作、构图、光线、运镜<textarea data-edit="visual" rows="6" ${lock}>${e(r.visual)}</textarea></label>
   <p class="sb-style">统一风格　${e(owner.styleBrief||'按原图')}</p>
   <div class="sb-images">${images.map(i=>`<img src="${e(h.imageUrl(i.url))}" alt="${i.id}">`).join('')}</div>
   <p>我方依据　${e(bound.join('；')||'不新增产品主张')}</p>
   ${r.grokPrompts?.length?`<details class="sb-codex"><summary>Grok 逐段提示词 · ${r.grokPrompts.length} 段</summary>${r.grokPrompts.map((p,i)=>`<label>第 ${i+1} 段<textarea data-edit="grokPrompt" data-idx="${i}" rows="4" ${lock}>${e(p)}</textarea></label>`).join('')}</details>`:''}
   ${r.blockers?.length?`<label>待解决事项 · 逐条处理后删除<textarea data-edit="blockers" rows="3" ${lock}>${e(r.blockers.join('\n'))}</textarea></label>`:''}
   <details><summary>本镜参考与替换记录</summary>${(r.referenceIds||[]).map(id=>{
    const a=ref(id);
    const diff=owner.rewriteResult?.requestId===scriptStatus(state).requestId?owner.rewriteResult.replacements.filter(v=>v.referenceId===id):[];
    return `<p>${e(a?.title)}　${e(a?.text)}</p>${diff.map(v=>`<p>${e(v.sourceValue||'表达结构')} → ${e(v.targetValue||'不沿用')}<br>${e(v.note)}</p>`).join('')}`;
   }).join('')}</details>`;
 }
 function preview(rows){
  const parts=clipRows(rows),warnings=readingWarnings(rows,owner.language),stats=speechStats(rows,owner.language);
  const blockers=rows.flatMap((r,i)=>r.blockers?.length?[{index:i,message:'镜头 '+(i+1)+' · '+r.blockers.length+' 项待核对'}]:[]);
  return `<div class="sb-line"><h3>连续口播</h3>${btn('copy','复制口播')}</div>
   <p class="sb-muted">${stats.count} ${stats.unit} · 约 ${stats.seconds} 秒口播 · ${captionCues(parts).length} 条字幕<br>${stats.hint}</p>
   ${mode==='script'&&!scriptStatus(state).stale&&stats.target!==seconds(rows)?btn('natural','按语速调整至 '+stats.target+' 秒'):''}
   <p class="sb-speech">${e(speech(rows)||'无口播')}</p>
   <div class="sb-alerts">${[...blockers,...warnings].map(w=>btn('select',w.message,`data-index="${w.index}"`)).join('')}</div>
   <div class="sb-line"><h4>制作顺序 · ${parts.length} 个片段</h4>${mode==='script'&&!scriptStatus(state).stale?btn('retime','按口播配时'):''}</div>
   <div class="sb-strip">${parts.map((r,i)=>`<button data-sb="select" data-index="${r.sourceIndex}" aria-current="${at===r.sourceIndex}">${number(i)}　${roles[r.kind]}<small>${r.start}–${r.end}s</small></button>`).join('')}</div>
   <p class="sb-muted">单段最长 15 秒。字幕按镜头时码分配，配音后可再校准。</p>
   <details><summary>完整文字预览</summary>${mode==='script'&&!scriptStatus(state).stale?btn('md','完整脚本 MD'):''}<pre>${e(scriptText(state,rows))}</pre></details>`;
 }
 function footer(){
  const flags=scriptStatus(state),planning=mode==='plan',candidate=mode==='candidate';
  const disabled=busy||flags.active?'disabled':'';
  let helper,buttons,fix='',tone='';
  if(planning){
   const issues=planIssues(state,draft);
   helper=issues[0]||'保存编排会更新连线。Codex 写脚本和提示词，审稿后交给 Grok 制作。';
   if(issues.length>1)helper+='（另有 '+(issues.length-1)+' 项）';
   const blockers=planIssues(state,confirmedPlan(draft));
   const quick=chosenScores().length&&!blockers.length&&draft.rows.every(r=>kind(r)!=='S'||r.factIds.every(id=>chosenScores().some(m=>m.referenceId===r.referenceId&&m.factId===id)));
   if(quick&&issues.length)helper='点击即确认已核对所列 '+draft.rows.length+' 个参考片段、'+uniq(draft.rows.flatMap(r=>r.factIds)).length+' 项商品依据和配图。只保存到画布。';
   buttons=issues.length?btn('pending','去核对下一项',quick?'':main)+(quick?btn('confirm-plan','全部确认并保存到画布',main+' '+(searching?'disabled':disabled)):''):btn('save','保存编排',disabled)+btn('to-canvas','保存并查看画布',disabled)+btn('exchange','保存并打开写稿',main+' '+disabled);
  }else if(candidate){
   helper='这是本次返回的新稿，载入后可编辑。当前稿将保留历史副本。';
   buttons=btn('apply','载入新稿并查看画布',main);
  }else{
   const issues=reviewIssues(state);
   helper=(issues[0]?.length>80?'请按右侧提示逐镜处理待核对事项。':issues[0])||(flags.approved?'本稿已审阅，后续生成需单独确认。':'核对口播、画面和商品依据后再确认。');
   const lock=flags.stale?'disabled':'';
   if(!flags.stale&&owner.shots.length){
    const actual=seconds(owner.shots),target=owner.targetDuration;
    if(target&&Math.abs(actual-target)>.01){
     tone='warning';
     helper='当前 '+actual+' 秒，目标 '+target+' 秒。';
     if(owner.shots.every(r=>Number.isFinite(r.duration)&&r.duration>0)&&target>=owner.shots.length){
      fix=btn('fit','一键配至 '+target+' 秒');
     }else helper+='请检查各镜时长和镜头数。';
    }else if(flags.approved){
     tone='success';
     helper='已确认本稿 · '+actual+' 秒。视频生成需另行确认。';
    }else if(issues.length)tone='warning';
   }
   buttons=btn('board','分镜画布',lock)+btn('download','文字稿 TXT',lock)+btn('srt','字幕 SRT',lock)+
    (flags.approved?btn('clips','Grok 视频方案',main):btn('approve','确认本稿',main+' '+lock));
  }
  const foot=$('.sb-foot');
  foot.dataset.tone=approvalError?'error':tone;
  foot.innerHTML=`<div class="sb-feedback"><div class="sb-hint" role="${approvalError?'alert':'status'}">${e(notice||helper)}</div>${fix}</div><div>${buttons}</div>`;
 }
 function render(keep=false){
  const expanded=keep&&$('.sb-other')?.open,settings=keep&&$('.sb-options')?.open;
  if(mode==='plan')scores=scorePlan(state,draft,refs);
  const detailsOpen=keep&&$('.sb-overview details')?.open;
  const oldTop=keep?$('.sb-detail')?.scrollTop:0;
  const flags=scriptStatus(state),planning=mode==='plan',rows=planning?draft.rows:shotsNow();
  at=Math.min(at,Math.max(rows.length-1,0));
  const actions=[['plan','编排镜头'],...(flags.pending?[['candidate','新稿待载入']]:[]),...(owner.shots.length?[['script','当前稿']]:[])];
  box.innerHTML=`<div class="sb-head"><div><strong>智能改编</strong><small>${e(state.product.asin)} · ${e(state.product.market)}</small></div>
   <div class="sb-tabs">${actions.map(([id,name])=>btn(id,name,`aria-current="${id===mode}"`)).join('')}</div>
   ${btn('close','×','aria-label="关闭编排与审稿"')}</div>
   <div class="sb-body">${timeline(rows,planning)}
   <div class="sb-detail">${planning?btn('match-picker','勾选卖点与匹配爆款','class="sb-pick" '+(flags.active||busy?'disabled':''))+`<details class="sb-alt"><summary>其他写稿方式</summary>${btn('grok-match','Grok 卖点匹配',flags.active||busy?'disabled':'')} ${btn('generate',flags.active||busy?'生成中…':'公司模型写稿',flags.active||busy?'disabled':'')}</details><details class="sb-options"><summary>全片设置 · ${e(draft.targetDuration||40)} 秒 · ${e(languages[draft.language]||draft.language)}</summary>${fields()}</details>`+plan():editor(rows)}</div>
   <div class="sb-overview">${planning?summary():`<div class="sb-label">${mode==='candidate'?'待载入':flags.stale?'已过期':flags.approved?'已审阅':'待审阅'}<span>${total(rows)}</span></div>${preview(rows)}`}</div></div>
   <div class="sb-foot"></div>`;
  footer();
  if(detailsOpen&&$('.sb-overview details'))$('.sb-overview details').open=true;
  if(expanded&&$('.sb-other'))$('.sb-other').open=true;
  if(settings&&$('.sb-options'))$('.sb-options').open=true;
  if(keep)$('.sb-detail').scrollTop=oldTop||0;
  $('.sb-row[aria-current=true]')?.scrollIntoView({block:'nearest'});
 }
 function openPhotos(){
  const photos=ownImages(state.product),rows=draft.rows;
  if(!rows.length||!photos.length){notice='请先选择镜头并添加商品照片。';footer();return;}
  const ids=rows.map(r=>r.imageIds.slice());
  const dialog=document.createElement('dialog');
  dialog.className='sb-photo-picker';dialog.setAttribute('aria-label','逐镜选图');
  let index=at,preview=ids[index][0]||photos[0].id;
  function draw(){
   const chosen=ids[index],current=photos.find(p=>p.id===preview)||photos[0];
   dialog.innerHTML=`<header><strong>第 ${index+1} / ${rows.length} 镜　${e(ref(rows[index].referenceId)?.title)}</strong><button data-back>取消</button></header>
    <div class="sp-main"><img class="sp-large" alt="${e(current.id)}" src="${e(h.imageUrl(current.url))}">
     <div><b>本镜已选 ${e(chosen.join('、')||'0 张')}</b><p>点照片放大，勾选下方图号。可多选。</p>
     <div class="sp-grid">${photos.map(pic=>`<div><button data-view="${pic.id}" aria-pressed="${pic.id===current.id}"><img src="${e(h.imageUrl(pic.url))}" alt="放大 ${pic.id}"></button><label><input type="checkbox" value="${pic.id}" ${picked(chosen.includes(pic.id))}>${pic.id}</label></div>`).join('')}</div></div></div>
    <footer><button data-step="-1" ${index?'':'disabled'}>上一镜</button><button data-step="1" ${index+1<rows.length?'':'disabled'}>下一镜</button><span role="status">应用后需保存编排</span><button data-pool>全片共用全部 ${photos.length} 张候选图</button><button data-done>应用选图</button></footer>`;
  }
  dialog.onchange=ev=>{
   const t=ev.target;
   ids[index]=toggle(ids[index],t.value,t.checked);
   if(t.checked)preview=t.value;
   draw();
  };
  dialog.onclick=ev=>{
   const button=ev.target.closest('button');if(!button)return;
   const d=button.dataset;
   if('back' in d)return dialog.close();
   if('view' in d){preview=d.view;draw();return;}
   if('step' in d){index+=Number(d.step);preview=ids[index][0]||photos[0].id;draw();return;}
   if('pool' in d){if(!confirm('将替换每一镜的手选配图，全部照片都会作为每镜的候选图。继续吗？'))return;rows.forEach((_,i)=>ids[i]=photos.map(p=>p.id));draw();return;}
   if('done' in d){
    if(rows!==draft.rows||owner!==h.getState().canvasCreation){dialog.close();return;}
    const missing=ids.findIndex(group=>!group.length);
    if(missing>=0){index=missing;draw();dialog.querySelector('[role=status]').textContent='请为第 '+(index+1)+' 镜至少选一张图';return;}
    rows.forEach((r,i)=>r.imageIds=ids[i]);at=index;formChanged();dialog.close();render();
   }
  };
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);draw();dialog.showModal();
 }
 function summary(){
  const issues=planIssues(state,draft);
  const high=chosenScores();
  const same=draft.rows.length>1&&draft.rows.every(r=>r.imageIds.length===1&&r.imageIds[0]===draft.rows[0].imageIds[0]);
  return `<div class="sb-label">写稿前检查 <span>${issues.length?issues.length+' 项待核对':'已就绪'}</span></div>
   ${same?`<div class="sb-warning">全片都在用 ${e(draft.rows[0].imageIds[0])}。${btn('photos','逐镜选图')}</div>`:''}
   ${issues.length?`<details ${high.length?'':'open'}><summary>查看 ${issues.length} 项待核对内容</summary><div class="sb-todo">${issues.map((x,i)=>btn('pending',x,'data-issue="'+i+'"')).join('')}</div></details>`:''}
   <h4>高分匹配 · ${high.length} 组　<small>≥ ${HIGH_SCORE} 分</small></h4>
   <small>${draft.rows.length} 镜头 · ${uniq(draft.rows.flatMap(r=>r.factIds)).length} 个卖点　${e(languages[draft.language]||draft.language)} ${e(draft.targetDuration||40)} 秒</small>
   ${libraryNotice?`<p class="sb-muted" role="status">${e(libraryNotice)}</p>`:''}
   <div class="sb-ranks">${high.map(m=>{
    const i=draft.rows.findIndex(r=>r.referenceId===m.referenceId),a=ref(m.referenceId),f=state.product.facts.find(f=>f.id===m.factId);
    return `<button data-sb="select" data-index="${i}" aria-current="${i===at}" title="${e(m.reason)}"><strong>${e(m.factId)} → ${e((a.originalReferenceId||a.id).split('-').at(-1))} <em class="sb-score">${m.score} 分</em></strong>
     <b>${number(i)} · ${e(clipName(a))}</b><span>${e(focusedEvidence(factForScript(f,draft).text,a))}</span>
     <small>${m.supplement?'同类库补充 · ':''}${e(m.method||'主题匹配')} · ${e(a.start)}–${e(a.end)}s</small></button>`;
   }).join('')||'<p class="sb-muted">未选中高分匹配，可从同类素材库补充。</p>'}</div>
   ${btn('rematch','重新匹配并从同类库补足',searching||busy||scriptStatus(state).active?'disabled':'')}
   <details><summary>全部镜头与商品依据</summary>

   ${draft.rows.map(r=>`<p><b>${e(r.factIds.join(' / ')||'叙事')}</b> → ${e(ref(r.referenceId)?.title)}<br><small>${e(ref(r.referenceId)?.start)}–${e(ref(r.referenceId)?.end)} 秒 · ${e(r.imageIds.join(' / '))}</small></p>`).join('')}

   <h4>已选我方依据</h4>${uniq(draft.rows.flatMap(r=>r.factIds)).map(id=>`<p><b>${e(id)}</b>　${e(factForScript(state.product.facts.find(f=>f.id===id)||{},draft).text)}</p>`).join('')}
   </details>`;
 }
 function saveCurrent(options){
  h.persist();h.refresh(true);h.publish?.(options);
 }
 function close(){
  if(dirty&&!confirm('编排还未保存，确定放弃本次编排修改？'))return;
  box.close();
 }
 box.addEventListener('cancel',event=>{event.preventDefault();close();});
 box.addEventListener('input',event=>{
  const el=event.target,d=el.dataset;
  if(owner!==h.getState().canvasCreation)return;
  const r=draft.rows[at];
  notice='';approvalError=false;
  if(d.edit){
   if(mode!=='script'||scriptStatus(state).stale)return;
   const shot=owner.shots[at];
   if(shot.grokPrompts&&['duration','visual'].includes(d.edit)){
    delete shot.grokPrompts;$('.sb-codex')?.remove();
    notice='画面或时长已修改，将按新内容重建本镜的 Grok 指令。';
   }
   if(d.edit==='grokPrompt')shot.grokPrompts[Number(d.idx)]=el.value;
   else shot[d.edit]=d.edit==='duration'?Number(el.value):d.edit==='blockers'?el.value.split('\n').filter(Boolean):el.value;
   if(d.edit==='duration'){
    clearResolvedTiming(owner.shots,owner.targetDuration);
    $('.sb-detail h3').textContent=number(at)+'　'+roles[shot.kind]+' · '+seconds(owner.shots.slice(0,at))+'–'+seconds(owner.shots.slice(0,at+1))+' 秒';
    const field=$('[data-edit="blockers"]');
    if(field)field.value=shot.blockers.join('\n');
   }
   owner.approvedHash=null;h.persist();h.refresh(false);
   $('.sb-list').outerHTML=timeline(owner.shots,false);
   $('.sb-overview').innerHTML=`<div class="sb-label">待审阅<span>${total(owner.shots)}</span></div>${preview(owner.shots)}`;
   footer();return;
  }
  if(d.setting)draft[d.setting]=el.value;
  else if('note' in d)r.note=el.value;
  else if('refSelect' in d){r.referenceId=el.value;r.note='';}
  else if('confirmRef' in d)draft.confirmed=toggle(draft.confirmed,r.referenceId,el.checked);
  else if(d.extract){applyFactSelection(draft,state.product.facts.find(f=>f.id===d.extract),el.value);(draft.rescore||=[]).push(d.extract);}
  else if(d.fact)r.factIds=toggle(r.factIds,d.fact,el.checked);
  else if(d.img)r.imageIds=toggle(r.imageIds,d.img,el.checked);
  else if(d.verify)draft.verified=toggle(draft.verified,d.verify,el.checked);
  else return;
  formChanged();
  if(d.setting||'note' in d){$('.sb-overview').innerHTML=summary();footer();}
  else render(true);
 });
 box.addEventListener('click',async event=>{
  const target=event.target.closest('[data-sb]');
  if(!target)return;
  const action=target.dataset.sb;
  notice='';approvalError=false;
  try{
   if(action==='close'){close();return;}
   if(owner!==h.getState().canvasCreation){box.close();h.toast('项目已切换，请重新打开编排。');return;}
   if(action==='photos'){openPhotos();return;}
   if(action==='pending'){
    const issue=planIssues(state,draft)[Number(target.dataset.issue||0)];
    if(!issue)return;
    const n=/^镜头 (\d+)/.exec(issue);
    if(n)at=Number(n[1])-1;
    notice=issue;render();
    const fid=issue.match(/· (\S+) 商品依据/)?.[1];
    const field=fid?$('.sb-detail [data-verify="'+CSS.escape(fid)+'"]'):issue.includes('参考原片')?$('[data-confirm-ref]'):issue.includes('配图')?$('[data-sb=photos]'):issue.includes('卖点')?$('.sb-detail [data-fact]'):null;
    const focus=field||(!n&&/时长|风格/.test(issue)?$('[data-setting="'+(issue.includes('风格')?'styleBrief':'targetDuration')+'"]'):$('.sb-pick'));
    if(focus){for(let parent=focus.closest('details');parent;parent=parent.parentElement.closest('details'))parent.open=true;focus.focus();focus.scrollIntoView({block:'center'});}
    return;
   }
   if(action==='rematch'){
    if((dirty||owner.autoProposal?.version===2||owner.shots?.length)&&!confirm('将按当前商品重新推荐参考与卖点，替换本次编排草稿。已保存的画布在再次保存前保持不变。'))return;
    const pending=searchLibrary(draft,true);render(true);await pending;return;
   }
   if(action==='match-picker'){
    openPicker(state,draft,refs,(rows,other,proposal)=>{
     if(owner!==h.getState().canvasCreation||!box.open||scriptStatus(state).active)throw Error('项目状态已变更。');
     draft.rows=rows;draft.proposal=proposal;
     draft.imports=[...draft.imports||[],...other];refs=refs.concat(other);scores=scorePlan(state,draft,refs);at=0;libraryNotice='';
     formChanged();render();
    },()=>{
     if(dirty&&!confirm('离开会放弃本次未保存的编排，继续去选择或拆解视频吗？'))return false;
     box.close();h.open('reverse');return true;
    });return;
   }
   if(['confirm-plan','to-canvas'].includes(action)){
    const next=action==='confirm-plan'?confirmedPlan(draft):draft;
    commitPlan(state,next);dirty=false;saveCurrent({flowBoard:true});box.close();return;
   }
   if(action==='grok-match'){
    openMatching(state,draft,refs,rows=>{
     if(owner!==h.getState().canvasCreation||!box.open||scriptStatus(state).active)throw Error('项目或生成状态已变化，请重新打开编排。');
     draft.rows=rows;formChanged();notice='已更新勾选，核对后保存编排或生成脚本。';render(true);
    });return;
   }
   if(['plan','script','candidate'].includes(action)){
    if(action==='candidate'&&!scriptStatus(state).pending)throw Error('当前编排没有待载入的新稿');
    if(action==='script'&&!owner.shots.length)throw Error('当前尚未载入脚本，请先生成并载入新稿');
    if(mode==='plan'&&dirty&&action!=='plan')throw Error('请先保存编排或关闭窗口放弃修改');
    mode=action;at=0;
   }else if(action==='select')at=Number(target.dataset.index);
   else if(action==='add'){
    const k=target.dataset.kind;
    const options=refs.filter(a=>a.kind===k&&!draft.rows.some(r=>r.referenceId===a.id));
    const a=options.find(r=>r.confirmed)||options[0];
    if(!a)throw Error('没有未使用的'+roles[k]+'片段，请从素材库引用或先回填解析。');
    const row=addRow(a.id);draft.rows.push(row);orderRows();at=draft.rows.indexOf(row);formChanged();
   }else if(action==='remove'){draft.rows.splice(at,1);formChanged();}
   else if(action==='up'||action==='down'){
    const to=at+(action==='up'?-1:1);
    if(kind(draft.rows[at])!=='S'||kind(draft.rows[to])!=='S')return;
    [draft.rows[at],draft.rows[to]]=[draft.rows[to],draft.rows[at]];at=to;formChanged();
   }else if(action==='board'){box.close();h.output();return;
   }else if(action==='exchange'){
    commitPlan(state,draft);dirty=false;draft=editPlan(state);
    const task=prepareScriptHandoff(state);saveCurrent();
    showWriter(external,{task,owner,persist:h.persist,apply(raw){
     if(h.getState().canvasCreation!==owner)throw Error('项目已切换，请重新打开脚本编排');
     importScriptHandoff(state,raw);delete owner.externalPaste;delete owner.codexPending;
     saveCurrent({openBoard:true});external.close();box.close();h.output();
    }});return;
   }else if(action==='save'||action==='generate'){
    if(busy)return;
    commitPlan(state,draft);dirty=false;draft=editPlan(state);
    saveCurrent();
    notice='编排已保存到画布，未提交生成。';
    if(action==='generate'){
     busy=true;notice='正在提交文字任务…';footer();
     try{await h.generate();}finally{busy=false;}
     if(owner!==h.getState().canvasCreation)return;
     const current=scriptStatus(state);
     if(current.pending){mode='candidate';at=0;notice='';}
     else notice=current.active?'正在改写，返回后会展示新稿。可以关闭，任务会继续。':h.error()||owner.rewriteJob?.error||'请检查模型配置和匹配。';
    }
   }else if(action==='apply'){
    takeResult(state);saveCurrent();mode='script';box.close();h.output();return;
   }else if(['natural','fit','retime'].includes(action)){
    if(scriptStatus(state).stale)throw Error('请先更新旧稿。');
    const originalTimes=owner.shots.map(s=>s.duration);
    if(action==='fit')fitDuration(owner.shots,owner.targetDuration);
    else{
     if(action==='natural'){
      const stats=speechStats(owner.shots,owner.language);
      (owner.scriptHistory||=[]).push({at:new Date().toISOString(),shots:structuredClone(owner.shots),targetDuration:owner.targetDuration,requestId:owner.scriptRequestId});
      const prior=owner.targetDuration;
      owner.targetDuration=stats.target;owner.durationPolicy='30-50';
      clearResolvedTiming(owner.shots,prior);
      owner.scriptRequestId=scriptStatus(state).requestId;
     }
     const times=distributeSpeech(owner.shots,owner.targetDuration||seconds(owner.shots),owner.language);
     owner.shots.forEach((r,i)=>{r.duration=times[i];});
     clearResolvedTiming(owner.shots,owner.targetDuration);
    }
    owner.shots.forEach((s,i)=>{if(originalTimes[i]!==s.duration)delete s.grokPrompts;});
    owner.approvedHash=null;saveCurrent();
    notice='已配至 '+seconds(owner.shots)+' 秒。'+(reviewIssues(state).length?'还有待处理项，请核对。':'核对后点击「确认本稿」。');
   }else if(action==='approve'){
    if(scriptStatus(state).stale)throw Error('编排已变更，请更新当前稿。');
    clearResolvedTiming(owner.shots,owner.targetDuration);
    if(owner.shots.some(s=>s.grokPrompts?.some(p=>!p.trim())))throw Error('请补全 Grok 逐段提示词。');
    approveCreation(state);saveCurrent();
   }else if(action==='store'){
    if(scriptStatus(state).stale)throw Error('请先更新旧稿。');
    await h.saveShot(at);h.publish?.();notice='本镜已保存到当前项目的'+roles[owner.shots[at].kind]+'库。';
   }else if(['clips','jimeng-clips'].includes(action)){
    if(!scriptStatus(state).approved)throw Error('脚本有更新，请重新审阅');
    if(action!=='clips')box.close();h.open(action);return;
   }else if(action==='copy'){
    notice=await copyText(speech(shotsNow()))==='copied'?'已复制连续口播。':'请选择口播文本复制。';footer();return;
   }else if(['srt','download','md'].includes(action)){
    const flags=scriptStatus(state);
    if(flags.stale||!owner.shots.length)throw Error('旧稿不能作为当前稿导出，请按当前编排重新生成。');
    const name=state.product.asin+'-'+owner.language+'-'+(flags.approved?'已审阅':'待审稿');
    if(action==='srt')downloadText(name+'.srt',srt(owner.shots),'application/x-subrip');
    else if(action==='md')downloadText(name+'.md',scriptDocument(state),'text/markdown');
    else downloadText(name+'.txt',(flags.approved?'已审阅':'待审阅')+'\n'+scriptText(state,owner.shots));
    notice='已导出当前编辑稿。';footer();return;
   }
   render();
  }catch(err){
   if(action!=='approve'){notice=err.message;footer();return;}
   approvalError=true;
   const actual=seconds(owner.shots),target=owner.targetDuration;
   if(target&&Math.abs(actual-target)>.01){
    notice='未确认 · 当前 '+actual+' 秒，目标 '+target+' 秒。';
    footer();$('.sb-feedback button')?.focus();return;
   }
   const issue=String(err.message);
   let i=owner.shots.findIndex(r=>issue.startsWith(r.id+'仍有阻塞'));
   if(i<0&&/^镜头 \d+/.test(issue))i=Number(issue.match(/^镜头 (\d+)/)[1])-1;
   if(i<0)i=owner.shots.findIndex(r=>issue.startsWith(r.id));
   if(i>=0&&i<owner.shots.length){
    at=i;notice='未确认 · 请检查第 '+(i+1)+' 镜。'+(owner.shots[i].blockers?.length?'请核实并处理标出的事项。':issue);
    render();
    const field=$('[data-edit="blockers"]')||$('[data-edit="visual"]');
    field?.focus();field?.scrollIntoView({block:'nearest'});
   }else{notice='未确认 · '+issue;footer();}
  }
 });
 box.addEventListener('close',()=>{
  if(parent!==window&&!document.querySelector('#shot-board[open]')&&!box.open)parent.postMessage({type:'meiying:storyboard-focus',open:false},location.origin);
  if(h.getState().canvasCreation===owner){h.refresh(true);if(owner.shots.length&&mode==='script')h.publish?.();}});
 document.addEventListener('click',event=>{
  const trigger=event.target.closest('[data-storyboard]');
  if(trigger)show(trigger.dataset.storyboard||'auto');
 });
 document.addEventListener('storyboard-task',event=>{
  if(!box.open||busy||h.getState().canvasCreation!==owner)return;
  const current=scriptStatus(state);
  if(current.pending&&!dirty&&mode==='plan'){mode='candidate';at=0;notice='';render();}
  else{notice=event.detail;footer();}
 });
 return {show};
}
