import {matchingRetry} from './script-review.mjs';
import {takeResult,scriptStatus} from './storyboard.mjs';
import {compileAgentFlow,flowRunIssues} from './content-flow.mjs';
import {confirmedTask,confirmMatching} from './creation-matching.mjs';
import {creationContext,readScriptReturn} from './generation-package.mjs?v=20261211-segment-script-1';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const actions={replace:'替换为我方属性',combine:'结合我方事实',omit:'删除无依据内容',needs_confirmation:'需补充我方资料'};
let provider=null;
function resultHTML(c){const result=c.rewriteResult;if(c.rewriteJob&&result?.jobId!==c.rewriteJob.id)return '<p>本次任务尚无新稿，原稿保留在脚本编辑区。</p>';if(!result)return '<p>Agent返回后，这里展示参考属性、我方改写和事实依据。</p>';let shots=[];try{shots=JSON.parse(result.raw).shots||[];}catch{}return `<h4>我方属性替换对照 · 待人工审核</h4>${result.replacements.map(r=>`<article class="rewrite-diff"><b>${esc(r.attribute)} · ${esc(actions[r.action]||r.action)}</b><p><small>参考：</small>${esc(r.sourceValue||'表达结构')}</p><p><small>我方：</small>${esc(r.targetValue||'不沿用该属性')}</p><blockquote>${esc(r.evidence||'无我方证据，按删除或待确认处理')} ${esc(r.factIds.join('、'))}</blockquote><p>${esc(r.note)}</p></article>`).join('')}<p>自动检查仅覆盖结构、引用、参数及部分材质；仍需核对语义、动作和画面。</p>${(result.audit?.issues||[]).map(i=>`<p class="creator-issue">${esc(i.shotId)}：${esc(i.message)}</p>`).join('')}<details open><summary>查看我方脚本方案 · ${shots.length}个镜头</summary><p>连续口播 · ${esc(shots.map(r=>r.text).join(" "))}</p>${shots.map((shot,i)=>`<article class="rewrite-diff"><b>${i+1}. ${esc(shot.title)} · ${shot.duration}秒</b><p>${esc(shot.text||'无口播')}</p><p>情绪 · ${esc(shot.emotion||"未标注")}</p><p>画面与独立提示词：${esc(shot.visual)}</p><small>我方依据：${esc(shot.factIds.join('、')||'不新增参数主张')}</small></article>`).join('')}</details><button type="button" data-agent="apply">载入这版我方脚本（待审阅）</button><small>${c.rewriteJob?.applied?'已载入；修改后仍需人工确认':'保留现稿，载入前不会覆盖当前脚本'}</small>`;}
function jobHTML(c){const job=c.rewriteJob;return job?`<p>Agent任务：${esc({queued:'排队中',running:'正在替换属性并生成脚本',done:'已返回，待审核',failed:'调用失败',needs_attention:'需要处理',interrupted:'执行中断',cancelled:'已取消'}[job.status]||job.status)} · ${esc(job.model||'')} ${esc(job.error||'')}</p><button type="button" data-agent="refresh">读取任务结果</button>`:'';}
export function rewritePanel(s){const c=s.canvasCreation;let graphSummary='读取当前已确认的镜头匹配';try{const plan=compileAgentFlow(s);if(plan.explicit)graphSummary='沿连线读取 '+plan.factIds.length+' 条我方事实、'+plan.referenceIds.length+' 个参考片段；未接入的内容不会发送';}catch(e){graphSummary='连线尚未完成：'+e.message;}return `<section class="product-rewrite-agent" data-agent-panel><h3>B 智能改编 · 产品替换 Agent</h3><p data-agent-graph>${esc(graphSummary)}</p><p>直接复用上面的爆款分析。按我方已核实的容量、材质、尺寸、功能与外观重写文案和画面，不重新反解原视频。</p><p data-agent-provider>${esc(provider?.configured?'公司模型已配置 · '+provider.model:provider?.message||'正在检查公司模型接口…')}</p><label>全片风格 · 每镜共用<textarea data-agent-style rows="3">${esc(c.styleBrief||"自然生活纪实，同一空间与主体，柔和侧光，暖中性色，平稳运镜，亲切口吻")}</textarea></label><label>成片 30–50 秒 · 默认 40 秒，单次生成最多 15 秒<input type="number" data-agent-duration min="30" max="50" step="1" placeholder="默认 40 秒" value="${c.targetDuration>=30&&c.targetDuration<=50?c.targetDuration:40}"></label><label class="creator-check"><input type="checkbox" data-agent-consent>我已核对本次商品资料和匹配，同意将其提交公司模型并使用API额度</label><button type="button" class="primary" data-agent="generate" ${provider?.configured?'':'disabled'}>按我方产品生成脚本</button><div data-agent-job>${jobHTML(c)}</div><div data-agent-result>${resultHTML(c)}</div><details><summary>公司模型设置（密钥仅存服务电脑）</summary><label>接口地址<input data-agent-config="baseUrl" value="${esc(provider?.baseUrl||'')}" placeholder="https://公司模型接口/v1"></label><label>模型名称<input data-agent-config="model" value="${esc(provider?.model||'')}" placeholder="填写公司模型名称"></label><label>接口类型<select data-agent-config="apiStyle"><option value="chat_completions" ${provider?.apiStyle==='chat_completions'?'selected':''}>Chat Completions 兼容接口</option><option value="responses" ${provider?.apiStyle==='responses'?'selected':''}>OpenAI Responses</option></select></label><label>API密钥（已配置时留空保留）<input data-agent-config="apiKey" type="password" autocomplete="off"></label><button type="button" data-agent="config">保存到本机后端</button></details></section>`;}
export function installRewriteAgent(h){
 const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('./product-agent.css',import.meta.url);document.head.append(stylesheet);
 let checking=false,busy=false;
 document.addEventListener('input',e=>{
  const el=e.target;if(!el.matches('[data-agent-style],[data-agent-duration]'))return;
  const c=h.getState().canvasCreation;
  if(el.hasAttribute('data-agent-style'))c.styleBrief=el.value;
  else c.targetDuration=el.value?Number(el.value):null;
  c.approvedHash=null;c.matchConfirmation=null;h.persist();
 });
 async function request(path,body){return h.request(path,body===undefined?{}:{method:'POST',body:JSON.stringify(body)});}
 function paint(){const c=h.getState().canvasCreation;document.querySelectorAll('[data-agent-provider]').forEach(el=>el.textContent=provider?.configured?'公司模型已配置 · '+provider.model+' · 最多输出 '+provider.maxOutputTokens+' token（按实际API用量计费）':provider?.message||'模型尚未连接');document.querySelectorAll('[data-agent="generate"]').forEach(el=>el.disabled=!provider?.configured||busy);document.querySelectorAll('[data-agent-job]').forEach(el=>el.innerHTML=jobHTML(c));document.querySelectorAll('[data-agent-result]').forEach(el=>el.innerHTML=resultHTML(c));}
 async function status(){try{provider=await request('/api/product-agent/status');paint();}catch(e){provider={configured:false,message:e.message};paint();}}
 function save(){h.persist();h.publish?.();}
 async function restore(){
  const state=h.getState(),owner=state.canvasCreation,record=owner.rewriteJob;
  if(!record||owner.sequenceEdited||record.applied||!['failed','needs_attention','interrupted','cancelled'].includes(record.status))return;
  const {jobs}=await request('/api/jobs');
  if(h.getState().canvasCreation!==owner||owner.rewriteJob!==record||owner.sequenceEdited)return;
  const next=matchingRetry(jobs,record,creationContext(state));
  if(!next)return;
  owner.rewriteJob={id:next.id,requestId:record.requestId,status:'queued',model:next.payload.model,generationBoard:true};
  await poll();
 }
 async function poll(){if(checking)return;const owner=h.getState().canvasCreation,record=owner.rewriteJob;if(!record)return;checking=true;try{const {job}=await request('/api/jobs/'+record.id);if(h.getState().canvasCreation!==owner||owner.rewriteJob!==record||job.id!==record.id)return;record.status=job.status;record.error=job.error;if(job.status==='done'&&owner.rewriteResult?.jobId!==job.id){owner.rewriteHistory||=[];if(owner.rewriteResult)owner.rewriteHistory.push(structuredClone(owner.rewriteResult));owner.rewriteResult={jobId:job.id,requestId:record.requestId,raw:job.result.raw,replacements:job.result.replacements,audit:job.result.audit,provider:job.result.provider};owner.scriptReturns||=[];owner.scriptReturns.push({jobId:job.id,raw:job.result.raw,at:new Date().toISOString()});if(record.generationBoard&&!owner.sequenceEdited&&scriptStatus(h.getState()).pending){
  try{takeResult(h.getState());}
  catch(error){record.loadError=error.message;}
 }
 h.refresh(false);}save();paint();
 if(record.status==='done'){
  feedback(record.applied?'脚本已填入分镜画布，待审阅。':'脚本已生成，请查看待审稿。');
  document.querySelector('#inspect-body [data-agent-result] details')?.scrollIntoView({block:'start'});
 }else if(job.error)feedback('脚本未完成。当前编排已保留，请在第 5 步查看。');else if(['queued','running'].includes(record.status))feedback('正在替换卖点并生成脚本，请勿重复提交。');
 }catch(e){feedback('无法读取任务进度，正在重连。');}finally{checking=false;}}
 let latestFeedback='';
 function feedback(text){
  latestFeedback=text;
  document.dispatchEvent(new CustomEvent('storyboard-task',{detail:text}));
  const hint=document.querySelector('.inspect-footer>p');
  if(hint&&document.querySelector('#inspect-body [data-agent-panel]'))hint.textContent=text;
 }
 function generateScript(){
  const panel=document.querySelector('#inspect-body [data-agent-panel]');
  if(!panel){feedback('请打开参考匹配的输入页');return;}
  if(scriptStatus(h.getState()).pending&&!document.querySelector('#storyboard[open]')){
   document.querySelector('#sb-current')?.click();return;
  }
  if(!document.querySelector('#storyboard[open]'))panel.scrollIntoView({block:'start'});
  return run(panel.querySelector('[data-agent="generate"]'),true);
 }
 document.addEventListener('click',e=>{const button=e.target.closest('[data-agent]');if(button)run(button);});
 async function run(button,quick=false){
  const panel=button.closest('[data-agent-panel]'),action=button.dataset.agent;
  if(action==='generate'&&busy)return;
  button.disabled=true;try{
  if(action==='config'){const data=Object.fromEntries([...panel.querySelectorAll('[data-agent-config]')].map(input=>[input.dataset.agentConfig,input.value]));provider=await request('/api/product-agent/config',data);panel.querySelector('[data-agent-config="apiKey"]').value='';paint();h.toast('模型设置已保存到本机后端');return;}
  if(action==='refresh'){await poll();return;}
  const s=h.getState(),c=s.canvasCreation;
  if(action==='apply'){takeResult(s);save();h.refresh(true);h.open('script');h.toast('我方脚本已载入，属性替换对照保留；审核后再生成视频');return;}
  if(action==='generate'){
   if(!quick&&!panel.querySelector('[data-agent-consent]').checked)throw Error('请先核对资料并勾选本次公司模型调用确认');
   if(['queued','running'].includes(c.rewriteJob?.status)){
    feedback('正在生成脚本，正在读取任务进度…');await poll();return;
   }
   feedback('正在检查画布连线和模型配置…');
   const issue=flowRunIssues(s,'script')[0];if(issue)throw Error(issue);
   busy=true;await status();
   if(h.getState().canvasCreation!==c)throw Error('商品已切换，请重新提交');
   if(!provider?.configured)throw Error(provider?.message||'请先配置公司模型');
   const field=panel.querySelector('[data-agent-duration]');
   if(!quick){
   if(!field.checkValidity())throw Error('请填写30–50之间的整秒');
   c.targetDuration=field.value?Number(field.value):40;c.durationPolicy='30-50';
   c.styleBrief=panel.querySelector('[data-agent-style]').value.trim()||'保持同一主体、场景、光线、色调和口吻';
   }
   if(c.sequenceEdited)throw Error('镜头编排有变更，请先应用编排并重连画布。');
   const plan=compileAgentFlow(s);
   const kinds=plan.rows.map(r=>s.library.find(a=>a.id===r.referenceId)?.kind);
   if(!/^HS+C$/.test(kinds.join('')))throw Error('请按钩子 → 卖点 → 收尾连接镜头，再点击「应用编排并重连画布」。');
   const missing=plan.rows.find((r,i)=>kinds[i]==='S'&&!r.factIds.length);
   if(missing)throw Error('请在「逐镜勾选卖点与配图」中为 '+missing.referenceId+' 勾选我方卖点，再应用编排。');
   compileAgentFlow(s,{apply:true});if(c.matchConfirmation?.requestId!==creationContext(s).requestId)confirmMatching(s);const task=confirmedTask(s),owner=c;
   if(c.rewriteJob?.requestId===task.requestId&&['queued','running'].includes(c.rewriteJob.status))throw Error('当前输入已有Agent任务，请读取原任务，避免重复调用');
   const key='rewrite-'+task.requestId+'-'+provider.fingerprint.slice(0,12)+'-'+(c.rewriteJob?.id||'initial');
   const {job}=await request('/api/product-agent/tasks',{context:task.context,approved:true,providerFingerprint:provider.fingerprint,idempotencyKey:key});
   if(h.getState().canvasCreation!==owner)throw Error('商品已切换；任务仍在任务中心保留，未写入新商品');
   c.rewriteJob={id:job.id,requestId:task.requestId,status:job.status,model:provider.model,generationBoard:true};save();paint();if(job.status==='done'){await poll();return;}if(job.error)throw Error('本次未能完成脚本，请在生成画布查看任务详情。');feedback('正在替换卖点并生成脚本，请勿重复提交。');panel.querySelector('[data-agent-job]').scrollIntoView({block:'center'});h.toast('Agent已开始复用分析并改写我方脚本，不会重新反解原视频');
  }
 }catch(error){feedback(error.message);h.toast(error.message);}finally{if(action==='generate')busy=false;if(button.isConnected)button.disabled=false;}
 }
 setInterval(()=>{const record=h.getState().canvasCreation.rewriteJob;if(record&&['queued','running'].includes(record.status))poll();},3000);
 status();return {status,poll,restore,generateScript,lastFeedback:()=>latestFeedback};
}
