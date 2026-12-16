import {currentCanvas,webScript} from './canvas-stage.mjs';
import {showReceipt} from './script-receipt.mjs';
import {creationContext as scriptContext} from './generation-package.mjs?v=20261211-segment-script-1';
import {matchingRetry} from './script-review.mjs';
import {installBatch} from './catalog-batch.mjs?v=20261216-folder-1';
import {installSharedLibrary} from './shared-library-ui.mjs?v=20261211-ownership-2';
import {installWorkbenchCanvas} from './workbench-canvas-ui.mjs?v=20261216-folder-1';
import {installReverseHistory} from './reverse-history-ui.mjs?v=20261210-history-1';
import {historyImportPayload,ownProductSnapshot} from './reverse-history.mjs?v=20261210-history-1';
import {backendBase} from './backend-base.mjs';
import {installRepairAssistant,startRepair} from './reverse-repair.mjs?v=20261210-images-1';
import {installSellingPlan,getSellingPlan,captureSellingPlan,planRecipeIssues} from './selling-plan.mjs?v=20261210-canvas-sync-1';
import {mountVideoDurations,rememberVideoDuration} from './video-duration-label.mjs?v=20261210-duration-1';
import {installCanvasStudio,closeCanvasFullscreen} from './canvas-studio.mjs?v=20261209-studio-1';
import {canvasLibrary} from './canvas-library.mjs?v=20261209-studio-1';
import {syncCanvasChain,installCanvasPorts} from './canvas-ports.mjs?v=20261210-evidence-1';
import {captureRecipeConnections,recipeConnectionIssues} from './selling-match.mjs?v=20261210-user-flow-1';
import {installSellingMatching} from './selling-match-ui.mjs?v=20261210-user-flow-1';
import {totalDuration} from './duration.mjs?v=20261209-duration-1';
import {projectNext} from './operator-flow.mjs?v=20261210-user-flow-1';
import {categoryOfProduct,categoryOfAsset,categoryLibrary,recipeCategoryIssues,syncCategoryState} from './library-category.mjs?v=20261209-studio-1';
import {installProduction,renderAssessment,renderProduction,acceptMixJob} from './production-ui.mjs?v=20261216-folder-1';
import {referenceAnalysisPrompt,formatRepairPrompt} from './reverse-prompt.mjs?v=20261210-json-1';
import {installWorkflow,submit as submitWorkflow,show as showWorkflow,upload as uploadWorkflow,uploadOwned,rebaseMedia,base as workflowBase,request as workflowRequest} from './workflow-ui.mjs?v=20261216-folder-1';
import {copyText} from './clipboard.mjs?v=20261209-operator-1';
import {productType} from './product-match.mjs?v=20261209-operator-1';
import {productFromVersion} from './product-context.mjs?v=20261210-evidence-1';
import {extractAnalysisJson,extractAnalysisResult,batchFromResults,importReverseBatch,migrateReverseReview} from './reverse-import.mjs?v=20261211-ownership-2';
import {pollReverseJob} from './reverse-client.mjs?v=20261209-operator-1';
import {aggregateEntry} from './catalog-model.mjs?v=20261209-operator-1';
import {batchSources} from './batch-products.mjs?v=20261209-operator-1';
import {openVideoPreview} from './video-preview.mjs?v=20261209-operator-1';
import {sampleToAssets} from './analysis-sample.mjs?v=20261209-operator-1';
import {renderSample} from './sample-view.mjs?v=20261209-operator-1';
import {catalog,initCatalog,updateCatalogFilter,loadCatalogRecord,renderCatalogResults} from './catalog-ui.mjs?v=20261209-operator-1';
import {adaptationProductKey,migrateAdaptationPolicy,clone,uid,validateSegment,createRecipe,recipeIssues,buildScript,scriptPrompt,scriptVoiceover,combinationPreview,touchRecipe,REVIEW_ITEMS,selectedProductContext,productVideoSlots,shotMediaStatus} from './domain.mjs?v=20261209-duration-1';
import {DEFAULT_INFO_FIELDS} from './product-view.mjs?v=20261209-operator-1';
import {loadState,storeState,storeFile,loadFile,clearState,clearFiles} from './storage.mjs?v=20261209-operator-1';
import {mountShotPreview} from './shot-preview.mjs?v=20261209-operator-1';
import {handoffText,renderImportFeedback} from './handoff.mjs?v=20261210-images-1';
import {languageExport} from './i18n.mjs?v=20261209-operator-1';
import {mountComposerBoard} from './composer-board.mjs?v=20261210-user-flow-1';
import {findVersion,candidateById,firstVersion,buildQueue,filterCandidatePicks,renderOurProducts,cachedProductImage} from './our-products.mjs?v=20261214-single-1';
import {shell,renderBatch,renderAnalysis,renderLibrary,renderComposer,renderDelivery} from './views.mjs?v=20261216-folder-1';
const $=s=>document.querySelector(s);
const productDefaults={rev:1,name:'请先选择我方商品',size:'',material:'',storage:'',bed:'',facts:[],images:[]};
let dragged=null;
const view={handoff:false,step:0,video:'V01',libraryKind:'all',libraryQuery:'',asset:null,preview:null,compare:false,deliveryTab:'script',bulk:null};
let reverseHistory,workbenchCanvas,unifiedLibrary;
let state,snapshot,candidates=[],fileUrls=new Map(),renderSerial=0,sample=null,sampleTab='overview',sampleSelected=[];
let shotPreviewHandle=null,shotPreviewSerial=0;
const allSources=()=>[...state.sources,...(state.referenceSources||[])];
const ctx=()=>({sharedLibrary:()=>unifiedLibrary?.render()||'',state,view,snapshot,candidates,catalog:catalog.manifest,issues:r=>recipeIssues(r,state.library,state.product,allSources()),active:()=>active(),media:s=>s?.fileKey?fileUrls.get(s.fileKey)||'':s?.url||''});
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('visible'),3200);}
function persist(){try{state.workspaceStep=view.step;state.workspaceVideo=view.video;state.workspaceCanvasMode=!!view.creativeCanvas;storeState(state);reverseHistory?.capture(state);return true;}catch{toast('本机保存失败，请导出备份；视频文件需单独保留');return false;}}
function render(){const referencePanel=document.querySelector('.reference-assistant');if(referencePanel)view.referenceAssistantOpen=referencePanel.open;if(view.step!==3&&view.step!==4)closeCanvasFullscreen();
 syncCategoryState(state);
 if(state.workspaceStep!==view.step||state.workspaceVideo!==view.video)persist();
 renderSerial++;
 destroyShotPreview();
 if(view.step===1&&!view.sampleOpen&&!view.handoff&&$('#analysis-workspace')){
  // Update editor fields and selected controls without replacing any player.
  const template=document.createElement('template');template.innerHTML=renderAnalysis(ctx());
  for(const selector of ['#analysis-status','#analysis-source-fields','#analysis-fields','.video-tabs']){
   const current=$(selector),next=template.content.querySelector(selector);if(current&&next)current.innerHTML=next.innerHTML;
  }
  document.querySelectorAll('[data-analysis-player]').forEach(panel=>{const hidden=panel.dataset.analysisPlayer!==view.video;if(hidden&&!panel.hidden)panel.querySelector('video')?.pause();panel.hidden=hidden;});
  document.querySelectorAll('.analysis-product-group [data-action="video"]').forEach(button=>{
   const id=button.dataset.id,s=source(id);button.classList.toggle('primary',id===view.video);button.textContent=`视频 ${s.slot||state.sources.indexOf(s)+1} · ${analysis(id)?.segments.length?'已有拆解':'填写拆解'}`;
  });
  wireMedia();return;
 }
 const canvas=currentCanvas(state);
 const generation=view.step===4&&(canvas?.rewriteJob||webScript(canvas)&&!view.flowBoard)&&!state.legacyAssessment;
 const composing=view.step===4&&!generation&&!state.legacyAssessment&&state.product?.asin;
 const showAssessment=composing?c=>renderComposer({...c,view:{...c.view,creativeCanvas:true}}):generation?()=>'<section class="wb-canvas-host wb-generation"><iframe title="当前工作台创作画布" id="workbench-creative-canvas" data-generation="true" data-owner="'+encodeURIComponent(JSON.stringify([canvas.productKey,state.sharedProject?.id||state.libraryProjectId,canvas.rewriteJob?.id||canvas.scriptRequestId]))+'" src="canvas-design.html?workbench=1&amp;stage=5&amp;v=20261216-folder-1"></iframe></section>':renderAssessment;
 const html=shell(ctx(),view.sampleOpen?renderSample(sample,sampleTab,sampleSelected):[renderBatch,renderAnalysis,renderLibrary,renderComposer,showAssessment,renderProduction][view.step](ctx()));
 const priorCanvas=document.querySelector('#workbench-creative-canvas');if(priorCanvas&&((view.step===3&&view.creativeCanvas)||generation)){const template=document.createElement('template');template.innerHTML=html;const nextFrame=template.content.querySelector('#workbench-creative-canvas');if(nextFrame&&nextFrame.dataset.generation===priorCanvas.dataset.generation&&nextFrame.dataset.owner===priorCanvas.dataset.owner){const syncText=document.querySelector('.wb-canvas-sync-status')?.textContent;for(const selector of ['header','.heading','.batch-strip','.workflow.six','.studio-aside','.wb-canvas-toolbar']){const current=selector==='header'?$('#app>header'):$(selector),next=template.content.querySelector(selector);if(current&&next)current.replaceWith(next);}for(const selector of ['.product-modal','.preview-modal']){const current=$(selector),next=template.content.querySelector(selector);if(current&&next)current.replaceWith(next);else if(current)current.remove();else if(next)document.querySelector('.studio-main>footer')?.before(next);}if(syncText&&$('.wb-canvas-sync-status'))$('.wb-canvas-sync-status').textContent=syncText;}else $('#app').innerHTML=html;}else if(view.step===5){const players=new Map([...document.querySelectorAll('video[data-prod-preview]')].map(v=>[v.dataset.prodPreview,v]));const template=document.createElement('template');template.innerHTML=html;template.content.querySelectorAll('video[data-prod-preview]').forEach(next=>{const old=players.get(next.dataset.prodPreview);if(old&&old.getAttribute('src')===next.getAttribute('src'))next.replaceWith(old);});$('#app').replaceChildren(template.content);}else $('#app').innerHTML=html;
 document.dispatchEvent(new Event("studio-view-mounted"));
 wireMedia();syncShotPreview();hydrateMedia();
 if(view.step===3&&!view.creativeCanvas)mountComposerBoard();workbenchCanvas?.mount();
}
const source=(id=view.video)=>allSources().find(s=>s.id===id);
const analysis=(id=view.video)=>state.analyses[id];
const active=()=>state.recipes.find(r=>r.id===state.activeRecipe);
const emptyAnalysis=()=>({origin:'manual',raw:'',rev:1,product:'',category:'',scriptType:'卖点讲解型',language:'',dna:'',notes:'',segments:[]});
const newSegment=(kind='S')=>({key:uid(),kind,start:'',end:'',title:'',text:'',translation:'',visual:'',tag:kind==='H'?'功能钩子':kind==='S'?'B1使用场景':'产品定格',audience:'',buyingPoint:'',reason:'',selected:true});
function newState(){return {schema:2,batch:'商品视频项目',product:clone(productDefaults),sources:[],analyses:{},library:[],recipes:[],activeRecipe:null,selection:{hook:'',selling:[],cta:''}};}
function saveVisible(){if(view.sampleOpen){persist();return;}if(view.step===1){const a=analysis();document.querySelectorAll('[data-analysis-field]').forEach(e=>a[e.dataset.analysisField]=e.value);document.querySelectorAll('[data-segment]').forEach(e=>{const s=a.segments.find(s=>s.key===e.dataset.segment);if(s)s[e.dataset.field]=e.type==='checkbox'?e.checked:e.value;});}if(view.step===4&&active()?.integrated&&view.deliveryTab==='script')document.querySelectorAll('[data-integrated]').forEach(e=>active().integrated[e.dataset.integrated]=e.value);persist();}
function invalidateSource(id){for(const r of state.recipes)if(r.parts.some(p=>p.asset.sourceId===id))r.checks=[];}
function dirtyAnalysis(){analysis().rev++;invalidateSource(view.video);}
async function copy(t){const status=await copyText(t);toast(status==='copied'?'已复制':'已选中完整文本，请按 Ctrl+C 复制');}
function analysisPrompt(){return referenceAnalysisPrompt(source()||{});}
function demoAnalysis(index){const a=emptyAnalysis();a.origin='demo';a.product='我方沙发演示结构（非原片观察）';a.scriptType=['卖点讲解型','生活场景型','测评对比型'][index];a.language='中文演示';a.dna='演示构想：暖调客厅功能展示，冷白材质微距，完整产品收尾。非原片反解。';a.raw='【演示分析】片段、时间点及文案为体验组合器而编写，未观看原片，不代表即梦结果。';const hooks=['这张沙发，还藏着一张床和一个储物空间。','客人留下过夜，客厅这样安排。','沙发下面，还有你没用上的空间。'];const bank=[[['抽拉成床','底座朝正前方抽出、软垫提起接近90°再向前落平。','P01'],['左侧隐藏储物','左侧长坐垫绕后端转轴向上至竖直90°，底箱固定。','P02']],[['条纹绒触感','手指顺着米白绒条轻抚，一次轻压与自然回弹。','P03'],['展开后的躺卧空间','完整床面全景，薄毯放在一角，保持结构清晰。','P04']],[['储物拿取场景','左侧盖板竖直90°打开，拿取薄毯后双手关闭。','P02'],['成床动作细节','正面机位保留底座抽拉与软垫提起落平的路径。','P01']]];a.segments=[{...newSegment('H'),start:0,end:3,title:['功能变化钩子','来客场景钩子','储物好奇钩子'][index],text:hooks[index],translation:hooks[index],visual:['抽拉成床动作衔接剪辑','展示客厅与展开床面','左侧储物盖向上掀起'][index],reason:'演示：先给出可见变化，引出后续卖点。',tag:index===1?'场景钩子':'功能钩子'},...bank[index].map(([title,visual,factId],i)=>({...newSegment('S'),start:3+i*4,end:7+i*4,title,text:title,translation:title,visual,tag:i===0?'B1使用场景':'B4美好呈现',factId,audience:'小户型客厅用户',buyingPoint:'让客厅空间承担更多用途'})),{...newSegment('C'),start:11,end:15,title:'完整产品收尾',text:'看看哪种摆放适合你的客厅。',translation:'看看哪种摆放适合你的客厅。',visual:'米白沙发床全景稳定，床面展开、储物盖关闭。',tag:'产品定格'}];return a;}
function seedOwnAssets(){
 const facts=((state.product&&state.product.facts)||[]).filter(f=>f.verified&&f.text?.trim());
 if(!facts.length)return toast('当前产品还没有已核实卖点，请先在第1步选择商品并勾选依据');
 let added=0;
 for(const f of facts){
  const text=String(f.text||'').trim();if(!text)continue;
  if(state.library.some(a=>!a.superseded&&a.kind==='S'&&a.createdForProduct&&adaptationProductKey(a.createdForProduct)===adaptationProductKey(state.product)&&(a.text===text||a.adaptedText===text)))continue;
  const id='S'+String(Math.max(0,...state.library.filter(a=>a.kind==='S').map(a=>Number(a.id.slice(1))||0))+1).padStart(2,'0');
  state.library.push({id,rev:1,kind:'S',categoryKey:categoryOfProduct(state.product).id,createdForProduct:clone(state.product),title:text.slice(0,18),text,visual:'',origin:'own',confirmed:true,adapted:true,adaptedText:text,adaptedVisual:'',factId:f.id,tag:'B1使用场景',level:'未分级',audience:'',buyingPoint:'',reason:'来自我方产品五点/资料',sourceId:null});
  added++;
 }
 if(!added)return toast('这些卖点已经在素材库里了');
 persist();render();toast(`已用产品资料生成 ${added} 条我方卖点素材`);
}
function pickOurProduct(spuCode,asin,site='',sku=''){
  let hit=findVersion(spuCode,asin,site,sku);
  if(!hit&&!asin)hit=firstVersion(spuCode);
  if(!hit){toast('没有找到这个产品版本');return;}
  const {spu,version}=hit;
  if(state.product.ourPick?.spu===spu.spu&&state.product.ourPick?.asin===version.asin&&state.product.ourPick?.site===version.site&&(!sku||state.product.sku===sku)&&!state.product.requiresContextReview){toast('当前已是这个商品，已保留你的工作进度');return;}
  if(state.product.ourPick?.spu!==spu.spu||state.product.ourPick?.asin!==version.asin||state.product.ourPick?.site!==version.site)state.candidatePicks=[];
  state.candPage=1;
  state.product=productFromVersion(hit,state.product);syncCategoryState(state);view.libraryCategory='current';view.asset=null;view.preview=null;view.bulk=null;
  for(const asset of state.library)if(asset.adapted){asset.adapted=false;asset.rev++;}
  state.recipes.forEach(r=>r.checks=[]);
  persist();view.step=0;render();
  document.querySelector('#candidates-panel')?.scrollIntoView({block:'start',behavior:'smooth'});
}
const BRIDGE=backendBase();

let reverseBusy=false;
async function autoDecompose(){
 const picked=filterCandidatePicks(state.product,state.candidatePicks||[]);
 const sources=picked.length?picked.map(p=>state.sources.find(s=>s.url===p.url)||{...p,...candidateById(p.id)?.item}):state.sources.filter(s=>s.enabled!==false&&s.url);
 if(!sources.length){toast('请先选择对应类型视频');return;}
 saveVisible();view.handoff=true;persist();render();toast('已生成交接单：复制链接和提示词到即梦，回来粘贴结果');
}

async function loadReverseBatch(){let data;try{const res=await fetch(`catalog/reverse-batch.json?t=${Date.now()}`,{cache:'no-store'});if(!res.ok)throw new Error(`HTTP ${res.status}`);data=await res.json();}catch(e){toast('没有找到 catalog/reverse-batch.json，请先跑 python -m pipeline.reverse_workflow');return;}const videos=(data.videos||[]).filter(v=>v&&v.videoId);if(!videos.length){toast('反解批次里没有视频');return;}applyReverseBatch(data);}
function applyReverseBatch(data,ask=true){
 const videos=(data.videos||[]).filter(v=>v?.videoId);if(!videos.length){toast('没有可导入的反解');return;}
 if(ask&&!confirm(`导入${videos.length}条反解？按视频来源对应到拆解表，新增素材均待校对；已有素材和脚本保留。`))return;
 try{
  saveVisible();const previous=state,imported=importReverseBatch(state,{...data,videos});state=imported.state;
  const activeIds=new Set(imported.sourceIds);state.referenceSources.push(...state.sources.filter(s=>!activeIds.has(s.id)));state.sources=state.sources.filter(s=>activeIds.has(s.id));state.batchProducts=state.sources.map(s=>({key:s.catalogKey||s.id,date:s.stats?.date||''}));
  if(!persist()){state=previous;return;}view.step=1;view.sampleOpen=false;view.video=imported.sourceIds[0];
  // A different source set needs a fresh player stack; normal tab switches remain local.
  const workspace=$('#analysis-workspace');if(workspace){const current=[...workspace.querySelectorAll('[data-analysis-player]')].map(p=>p.dataset.analysisPlayer);if(current.length!==state.sources.filter(s=>s.enabled!==false).length||state.sources.filter(s=>s.enabled!==false).some(s=>!current.includes(s.id)))workspace.removeAttribute('id');}
  render();toast(`已导入${imported.sourceIds.length}条反解，新增${imported.added}个待校对素材；不会自动标记为已核实。`);return imported;
 }catch(e){toast(`导入失败：${e.message}，原有数据未覆盖`);}
}

function nextAssetId(kind){return kind+String(Math.max(0,...state.library.filter(a=>a.kind===kind).map(a=>Number(a.id.slice(1))||0))+1).padStart(2,'0');}
function bankAsset(s,a,src,{confirmed=false}={}){state.analysisRecords ||= {};const analysisRef=`${src.id}:v${src.rev}:a${a.rev}`;state.analysisRecords[analysisRef]={...clone(a),sourceSnapshot:clone(src),savedAt:new Date().toISOString()};let asset=state.library.find(x=>x.sourceId===src.id&&x.sourceRev===src.rev&&x.segmentKey===s.key&&!x.superseded&&x.kind===s.kind);const old=asset?clone(asset):null;if(!asset){asset={id:nextAssetId(s.kind),rev:0};state.library.push(asset);}Object.assign(asset,{...clone(s),id:asset.id,rev:asset.rev+1,segmentKey:s.key,sourceId:src.id,sourceRev:src.rev,analysisRev:a.rev,analysisRef,origin:a.origin,confirmed:confirmed&&a.origin!=='demo',factId:old?.factId||s.factId||'',adapted:a.origin==='demo',adaptedText:old?.adaptedText||'',adaptedVisual:old?.adaptedVisual||'',sourceSnapshot:clone(src),level:old?.level||'未分级'});for(const r of state.recipes)if(r.parts.some(p=>p.asset.id===asset.id))r.checks=[];}
function archiveSegments(){saveVisible();const a=analysis(),src=source(),segments=a.segments.filter(s=>s.selected);if(!segments.length){toast('请勾选要入库的片段');return;}if(a.origin!=='demo'&&!$('#confirm-source')?.checked){toast('请先对照原片并勾选校对确认');return;}const issues=segments.flatMap(s=>validateSegment(s,a.origin==='demo'?{duration:15}:src).map(x=>`${s.title||'片段'}：${x}`));if(issues.length){toast(issues[0]);return;}segments.forEach(s=>bankAsset(s,a,src,{confirmed:true}));persist();toast(`${segments.length}个片段已入库${a.origin==='demo'?'（演示）':''}`);view.step=2;view.libraryKind=segments[0].kind;render();}
function applyRecipe(id){const r=state.recipes.find(r=>r.id===id);if(!r)return;const categoryIssues=recipeCategoryIssues(r,state.product,allSources(),state.analysisRecords||{});if(categoryIssues.length){toast(categoryIssues[0]);return;}state.activeRecipe=id;state.selection={hook:r.parts.find(p=>p.asset.kind==='H')?.asset.id||'',selling:r.parts.filter(p=>p.asset.kind==='S').map(p=>p.asset.id),cta:r.parts.find(p=>p.asset.kind==='C')?.asset.id||'C00'};}
function createCurrent(selection=state.selection,name){try{const chosen=[selection.hook,...selection.selling||[],selection.cta].map(id=>canvasLibrary(state).find(a=>a.id===id));if(chosen.some(a=>!a||!a.confirmed||a.origin==='demo')||recipeCategoryIssues({parts:chosen.map(asset=>({asset}))},state.product,allSources(),state.analysisRecords||{}).length)throw Error('请选择已校对的素材；跨品类表达请先通过分类素材库手动加入画布');const r=createRecipe({...selection,name:name||`方案${String(state.recipes.length+1).padStart(2,'0')}`},canvasLibrary(state),state.product);captureRecipeConnections(r,state);captureSellingPlan(r,state);state.recipes.push(r);applyRecipe(r.id);persist();return r;}catch(e){toast(e.message);return null;}}
async function wireMedia(){mountVideoDurations();const samplePlayer=$('#sample-player');if(samplePlayer)samplePlayer.onerror=()=>$('#sample-media-error')?.removeAttribute('hidden');for(const el of document.querySelectorAll('video[data-reference-url]'))el.onerror=()=>el.parentElement.querySelector('.media-error')?.removeAttribute('hidden');const serial=renderSerial;for(const el of document.querySelectorAll('video[data-source]')){const s=el.dataset.assetSource?state.library.find(a=>a.id===el.dataset.assetSource)?.sourceSnapshot:source(el.dataset.source);if(!s)continue;if(s.fileKey&&!fileUrls.has(s.fileKey)){try{const f=await loadFile(s.fileKey);if(f)fileUrls.set(s.fileKey,URL.createObjectURL(f));}catch{}if(serial!==renderSerial)return;}const src=s.serverMedia?.url||(s.fileKey?fileUrls.get(s.fileKey):s.url);if(src){if(el.getAttribute('src')!==src)el.src=src;}else el.parentElement.querySelector('.media-error')?.removeAttribute('hidden');el.onerror=()=>el.parentElement.querySelector('.media-error')?.removeAttribute('hidden');el.onloadedmetadata=()=>{if(el.dataset.clipStart&&Number.isFinite(el.duration))el.currentTime=Math.min(Number(el.dataset.clipStart),el.duration);};el.ontimeupdate=()=>{if(el.dataset.clipEnd&&el.currentTime>=Number(el.dataset.clipEnd))el.pause();};}}
function confirmReplacement(s){return !analysis(s.id)?.segments.length&&!state.library.some(a=>a.sourceId===s.id)||confirm(`更换${s.id}会清空该视频拆解表；旧素材保留来源并提示过期。继续？`);}
function saveSource(id){const s=source(id),choice=$(`[data-picker="${id}"]`).value,input=$(`[data-url="${id}"]`).value.trim(),chosen=choice?candidates.find(c=>c.url===choice):null;const url=input||chosen?.url||s.url;if(!url&&!s.fileKey){toast('请选择候选、粘贴链接或上传文件');return;}if(url){try{if(!['http:','https:'].includes(new URL(url).protocol))throw Error();}catch{toast('请输入有效http或https视频链接');return;}}if(state.sources.some(x=>x.id!==id&&url&&x.url===url)){toast('这条视频已在其他槽位');return;}const changed=url!==s.url;if(changed){if(!confirmReplacement(s))return;Object.assign(s,{rev:s.rev+1,url,fileKey:null,fileName:null,title:chosen?.title||'手动导入参考视频',sourceKind:chosen?'mcp':'url',productId:chosen?.productId||null,stats:chosen?.stats||null,duration:null,selectedContext:null,includedFields:[]});state.analyses[id]=emptyAnalysis();invalidateSource(id);}const dur=$(`[data-source-duration="${id}"]`).value;const duration=changed||dur===''?null:Number(dur);if(s.duration!==duration){s.duration=duration;invalidateSource(id);}persist();render();toast(`${id}来源已保存`);}
function saveProduct(){const p=clone(state.product);p.requiresContextReview=false;p.contextIsolationVersion=1;for(const key of ['name','size','material','storage','bed'])p[key]=$(`#product-${key}`).value.trim();if(!p.name){toast('请填写产品名称；没有核实的结构规则可留空');return;}p.facts=p.facts.map(f=>({...f,text:$(`[data-fact-text="${f.id}"]`).value.trim(),verified:$(`[data-fact="${f.id}"]`).checked}));if(JSON.stringify(p)!==JSON.stringify(state.product)){p.rev++;state.product=p;state.recipes.forEach(r=>r.checks=[]);}persist();toast('产品已保存，旧脚本保留原快照并提示过期');render();}
function saveAsset(){const a=state.library.find(x=>x.id===view.asset);if(!a)return;for(const k of ['title','adaptedText','adaptedVisual','factId','level']){const e=$(`#asset-${k}`);if(e)a[k]=e.value.trim();}a.adapted=$('#asset-adapted').checked;if(a.adapted)a.adaptationProductKey=adaptationProductKey(state.product);if($('#asset-source-confirmed'))a.confirmed=$('#asset-source-confirmed').checked;a.rev++;for(const r of state.recipes)if(r.parts.some(p=>p.asset.id===a.id))r.checks=[];persist();toast('适配已保存，旧脚本需同步版本');render();}
function integrate(){saveVisible();const chain=getSellingPlan(state)?{enabled:false}:syncCanvasChain(state);if(chain.enabled&&!chain.complete){persist();render();toast(chain.issues[0]);return;}const selected=[state.selection.hook,...state.selection.selling||[],state.selection.cta];let r=active();if(!r||JSON.stringify(r.parts.map(p=>p.asset.id))!==JSON.stringify(selected)){r=createCurrent();if(!r)return;}const changed=captureRecipeConnections(r,state),planChanged=captureSellingPlan(r,state);if(changed||planChanged)touchRecipe(r);const issues=[...recipeConnectionIssues(r,state),...planRecipeIssues(r,state)];persist();if(issues.length){toast(issues[0]);render();document.querySelector('.selling-review')?.setAttribute('open','');document.querySelector('.selling-review')?.scrollIntoView({block:'start'});return;}view.step=4;render();toast('已带入人工确认的卖点连线，下一步适配与评分');}
function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
async function restoreBackup(file){
 if(file.size>20*1024*1024){toast('备份文件过大，请确认是工作台导出的JSON');return;}
 let backup;
 try{backup=JSON.parse(await file.text());}catch{toast('备份文件不是有效JSON');return;}
 const saved=backup?.kind==='meiying_demo_backup'?backup.state:backup?.state||backup;
 if(!saved||saved.schema!==2||!Array.isArray(saved.sources)||!Array.isArray(saved.library)){toast('这不是本工作台的备份文件');return;}
 if(!confirm(`恢复备份会覆盖当前本机数据（${saved.library.length}个素材、${saved.recipes?.length||0}个脚本）。继续？`))return;
 saveVisible();
 state={...newState(),...clone(saved)};migrateAdaptationPolicy(state);
 state.analyses||={};state.recipes||=[];state.library||=[];state.analysisRecords||={};state.catalogSelections||=[];
 syncCategoryState(state);if(!state.selection)state.selection={hook:'',selling:[],cta:'C00'};
 if(!state.referenceSelection)state.referenceSelection={productId:snapshot.rows[0]['商品ID'],fields:[...DEFAULT_INFO_FIELDS],videoSlots:[1,2,3],durations:{}};
 view.step=0;view.sampleOpen=false;view.video=state.sources.find(s=>s.enabled!==false)?.id||'V01';view.asset=null;view.preview=null;view.bulk=null;
 fileUrls.clear();
 persist();render();
 toast(`已恢复备份：${state.sources.length}条来源、${state.library.length}个素材、${state.recipes.length}个脚本`);
}
async function resetDemo(){
 if(!confirm('重置会清空本机保存的批次、素材、脚本和本地视频，恢复初始演示状态；已导出的文件不受影响。继续？'))return;
 try{clearState();await clearFiles();}catch{}
 fileUrls.clear();
 state=newState();
 view.step=0;view.sampleOpen=false;view.video='V01';view.asset=null;view.preview=null;view.bulk=null;view.compare=false;
 persist();render();
 toast('已重置为初始演示状态');
}
function exportPack(format='json',backup=false){saveVisible();if(backup){download('三视频工作台备份.json',JSON.stringify({kind:'meiying_demo_backup',exportedAt:new Date().toISOString(),state},null,2),'application/json');toast('已导出文本备份；本地视频需单独保留');return;}const r=active();if(!r){toast('请先保存一套脚本组合');return;}const issues=recipeIssues(r,state.library,state.product,allSources()),checked=!issues.length&&r.checks.length===REVIEW_ITEMS.length&&!!r.integrated;const pack={schema:2,mode:'free_demo',status:r.returnedVideo?.reviewed?'video_reviewed':r.returnedVideo?'video_pending_review':checked?'script_checked_no_video':'draft_not_production_ready',recipe:clone(r),issues,product:r.productSnapshot,currentProductRev:state.product.rev,sourceRecords:r.parts.map(p=>({assetId:p.asset.id,sourceId:p.asset.sourceId,start:p.asset.start,end:p.asset.end,ranges:clone(p.asset.ranges||[{start:p.asset.start,end:p.asset.end}]),sourceShots:clone(p.asset.source_shots||[]),origin:p.asset.origin,source:p.asset.sourceSnapshot||null,analysisRef:p.asset.analysisRef||null})),analysisRecords:Object.fromEntries(r.parts.map(p=>p.asset.analysisRef).filter(Boolean).map(id=>[id,state.analysisRecords?.[id]||null])),generation:r.returnedVideo?'returned_video':'not_executed',videoReview:r.returnedVideo?.reviewed?'reviewed':'not_executed',paidCalls:0};const integrated=issues.length?{...(r.integrated||{}),prompt:'【不可用于生成：先解决以下问题并重新整合】\n'+issues.join('\n'),voiceover:''}:r.integrated||buildScript(r,r.productSnapshot);let content,type,ext;if(format==='json'){content=JSON.stringify(pack,null,2);type='application/json';ext='json';}else if(format==='txt'){content=`【状态】${r.returnedVideo?.reviewed?'成片已审片':r.returnedVideo?'成片待审片':checked?'脚本已检查，等待成片':'草稿待核对'}\n${issues.join('\n')}\n\n${integrated.prompt}`;type='text/plain;charset=utf-8';ext='txt';}else{content=`# ${r.name}｜${totalDuration(r.parts)}秒制作包\n\n状态：${r.returnedVideo?.reviewed?'成片已审片':r.returnedVideo?'成片已回传，待审片':checked?'脚本已检查，等待成片':'草稿待检查'}\n整合方式：规则模板＋人工编辑，未调用AI。\n产品版本：v${r.productRev}（当前v${state.product.rev}）\n\n## 待解决\n${issues.map(x=>'- '+x).join('\n')||'规则检查无阻塞；人工检查单独记录。'}\n\n## 视频生成提示词\n${integrated.prompt}\n\n## 后期口播\n${integrated.voiceover}\n\n## 来源\n${r.parts.map(p=>`- ${p.asset.id} v${p.asset.rev}：${p.asset.sourceId||'我方自有'} ${(p.asset.ranges||[{start:p.asset.start,end:p.asset.end}]).map(r=>`${r.start??''}–${r.end??''}秒`).join(' ＋ ')}；${p.asset.origin}；${p.asset.sourceSnapshot?.url||p.asset.sourceSnapshot?.fileName||'无原片'}\n  原文：${p.asset.text}\n  我方改编：${p.asset.adaptedText}`).join('\n')}\n\n## 产品图清单\n同款同色：正面、侧面、背面、材质细节；仅对已核实功能补充操作状态图。图片尚未在工作台验证。\n\n## 检查\n${REVIEW_ITEMS.map((x,i)=>`- [${r.checks.includes(i)?'x':' '}] ${x}`).join('\n')}\n\n成片：${r.returnedVideo?'已回传':'未回传'}；审片：${r.returnedVideo?.reviewed?'已记录人工审片':'待审片'}；本工作流付费接口调用0次。`;type='text/markdown;charset=utf-8';ext='md';}download(`${r.name}-制作包.${ext}`,content,type);toast('制作包已导出，含来源与真实状态');}
function destroyShotPreview(){shotPreviewSerial++;if(shotPreviewHandle){try{shotPreviewHandle.destroy();}catch(error){console.warn(error);}shotPreviewHandle=null;}}
function syncShotPreview(){
  if(view.step!==4||view.sampleOpen||view.deliveryTab!=='preview')return;
  const r=active(),root=$('#shot-preview-root');
  if(!r?.integrated||!root)return;
  const serial=shotPreviewSerial;
  mountShotPreview(root,{shots:r.integrated.shots,productName:r.productSnapshot?.name||'',resolveSource:resolveShotSource})
    .then(handle=>{if(serial===shotPreviewSerial)shotPreviewHandle=handle;})
    .catch(error=>{console.warn(error);if(serial===shotPreviewSerial&&root.isConnected)root.innerHTML='<div class="empty">预览加载失败，请确认来源视频仍可读取。</div>';});
}
async function hydrateMedia(){
  const nodes=[...document.querySelectorAll('[data-media-key]')];
  for(const node of nodes){
    const key=node.dataset.mediaKey;
    if(!key||node.dataset.hydrated==='1')continue;
    const shared=state.library.flatMap(a=>a.media||[]).find(m=>m.fileKey===key&&m.serverMedia);
    let url=shared?.serverMedia?.url||fileUrls.get(key);
    if(!url){
      const file=await loadFile(key);
      if(!file)continue;
      url=URL.createObjectURL(file);
      fileUrls.set(key,url);
    }
    if(node.tagName==='IMG')node.src=url;else node.src=url;
    node.dataset.hydrated='1';
  }
}
async function resolveShotSource(shot){
 const own=state.library.find(a=>a.id===shot.assetId)?.media?.[0];if(own){if(own.serverMedia)return {url:own.serverMedia.url,kind:own.kind};if(own.fileKey){if(fileUrls.has(own.fileKey))return {url:fileUrls.get(own.fileKey),kind:own.kind};const f=await loadFile(own.fileKey);if(f){const u=URL.createObjectURL(f);fileUrls.set(own.fileKey,u);return {url:u,kind:own.kind};}}}
  const asset=state.library.find(a=>a.id===shot.assetId);
  const src=asset?.sourceSnapshot||allSources().find(s=>s.id===(asset?.sourceId||shot.sourceId));
  if(!src)return '';
  if(src.fileKey){
    if(fileUrls.has(src.fileKey))return fileUrls.get(src.fileKey);
    const file=await loadFile(src.fileKey);
    if(!file)return '';
    const url=URL.createObjectURL(file);fileUrls.set(src.fileKey,url);return url;
  }
  return src.serverMedia?.url||src.url||'';
}
function srtTime(sec){const s=Math.max(0,Number(sec)||0),h=Math.floor(s/3600),m=Math.floor((s%3600)/60),x=(s%60).toFixed(3).padStart(6,'0');return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${x.replace('.',',')}`;}
function safeFile(name){return String(name||'脚本').replace(/[\\/:*?"<>|]+/g,'-').slice(0,60);}
function exportSrt(){const r=active();if(!r?.integrated){toast('请先整合脚本');return;}const body=r.integrated.shots.map((s,i)=>`${i+1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${s.text||''}\n`).join('\n');download(`${safeFile(r.name)}.srt`,body,'text/plain;charset=utf-8');toast('SRT 字幕已导出');}
function csvCell(v){const s=String(v??'');return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;}
function exportCsv(){const r=active();if(!r?.integrated){toast('请先整合脚本');return;}const head=['序号','起(s)','止(s)','时长(s)','素材ID','来源视频','源片段起(s)','源片段止(s)','镜头类型','标签','标题','字幕文案','画面描述','素材状态','需要补什么'];const rows=r.integrated.shots.map((s,i)=>{const st=shotMediaStatus(s);return [i+1,s.start,s.end,(Number(s.end)-Number(s.start)).toFixed(1),s.assetId,s.sourceId||'我方自有',s.sourceStart??'',s.sourceEnd??'',s.kind,s.tag||'',s.title,s.text,s.visual,st.status,st.need];});const body='\ufeff'+[head,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');download(`${safeFile(r.name)}-剪辑清单.csv`,body,'text/csv;charset=utf-8');toast('剪辑清单已导出');}
function exportLangs(format='json'){const r=active();if(!r?.integrated){toast('请先整合脚本');return;}const data=languageExport(r,r.productSnapshot);if(format==='json'){download(`${safeFile(r.name)}-多语.json`,JSON.stringify(data,null,2),'application/json');}else{const md=`# ${r.name}｜多语版本（术语表）\n\n覆盖：${data.coverage.translated}/${data.coverage.total} 镜完全命中；未命中 ${data.coverage.missingShotIndexes.join('、')||'无'}。\n\n${data.shots.map(s=>`## ${s.index}｜${s.start}–${s.end}s ${s.zh.title}\n\n- 中文：${s.zh.text}\n- EN：${s.en.text||'待翻译'}\n- FR：${s.fr.text||'待翻译'}\n- DE：${s.de.text||'待翻译'}\n- ES：${s.es.text||'待翻译'}`).join('\n\n')}\n\n> ${data.note}`;download(`${safeFile(r.name)}-多语.md`,md,'text/markdown;charset=utf-8');}toast('多语版本已导出（待母语校对）');}
document.addEventListener('dragstart',e=>{const part=e.target.closest('[data-drag-index]');if(part){dragged=Number(part.dataset.dragIndex);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragged));}});
document.addEventListener('dragover',e=>{if(e.target.closest('[data-drag-index]'))e.preventDefault();});
document.addEventListener('drop',e=>{const part=e.target.closest('[data-drag-index]');if(!part||dragged===null)return;e.preventDefault();const r=active(),target=Number(part.dataset.dragIndex);if(dragged>0&&target>0&&dragged<r.parts.length-1&&target<r.parts.length-1){const [item]=r.parts.splice(dragged,1);r.parts.splice(target,0,item);touchRecipe(r);applyRecipe(r.id);persist();render();}dragged=null;});
document.addEventListener('input',e=>{if(e.target.matches('[data-handoff-raw]')){state.handoffDrafts||={};state.handoffDrafts[e.target.dataset.handoffRaw]=e.target.value;if(state.handoffImportErrors)delete state.handoffImportErrors[e.target.dataset.handoffRaw];document.querySelectorAll('[data-import-feedback]').forEach(x=>{if(x.dataset.importFeedback===e.target.dataset.handoffRaw)x.remove();});persist();return;}if(e.target.id==='our-query'){state.ourQuery=e.target.value;persist();const panel=$('#our-products-panel');if(panel){panel.outerHTML=renderOurProducts(ctx());const next=$('#our-query');if(next){next.focus();next.setSelectionRange(next.value.length,next.value.length);}}return;}if(e.target.id==='catalog-search'){updateCatalogFilter('query',e.target.value);if($('#catalog-results'))$('#catalog-results').innerHTML=renderCatalogResults();return;}if(e.target.matches('[data-analysis-field],[data-segment]')){dirtyAnalysis();saveVisible();}if(e.target.matches('[data-integrated]')&&active()?.integrated){active().integrated[e.target.dataset.integrated]=e.target.value;active().integrated.edited=true;active().checks=[];persist();if($('#delivery-status'))$('#delivery-status').textContent='文字已修改，请重新检查';}if(e.target.id==='library-query'){view.libraryQuery=e.target.value;$('#asset-cards').innerHTML=renderLibrary(ctx(),true);}});
document.addEventListener('change',async e=>{const el=e.target;
  if(el.matches('[data-shot-field]')&&active()?.integrated){const r=active(),shot=r.integrated.shots[Number(el.dataset.shot)];if(shot){shot[el.dataset.shotField]=el.value;delete r.integrated.translations;delete r.integrated.translationMethod;r.integrated.prompt=scriptPrompt(r.integrated.shots,r.productSnapshot);r.integrated.voiceover=scriptVoiceover(r.integrated.shots);r.integrated.edited=true;r.checks=[];persist();const prompt=$('[data-integrated="prompt"]'),voice=$('[data-integrated="voiceover"]');if(prompt)prompt.value=r.integrated.prompt;if(voice)voice.value=r.integrated.voiceover;if($('#delivery-status'))$('#delivery-status').innerHTML='<b>镜头已修改</b><br>提示词与口播已重算，请重新完成人工检查。';toast('镜头已更新');}return;}if(el.matches('[data-analysis-duration]')){const value=el.value;source().duration=value===''?null:Number(value);invalidateSource(view.video);persist();return;}if(el.matches('[data-catalog-choice]')){toggleCatalogProduct(el.dataset.catalogChoice,el.checked);return;}if(el.matches('[data-sample-asset]')){sampleSelected=sampleSelected.filter(x=>x!==el.dataset.sampleAsset);if(el.checked)sampleSelected.push(el.dataset.sampleAsset);updateSampleCount();return;}if(el.matches('[data-handoff-file]')){const f=el.files[0];if(!f)return;if(f.size>1024*1024){toast('请导入1MB以内的文本结果');return;}const sid=el.dataset.handoffFile;state.handoffDrafts||={};state.handoffDrafts[sid]=await f.text();persist();render();toast('文件已带入，请点击回填并核对');return;}if(el.matches('[data-library-category]')){view.libraryCategory=el.value;view.asset=null;view.libraryQuery='';render();return;}if(el.id==='sample-select-all'){sampleSelected=el.checked?sample.assets.map(a=>a.id):[];document.querySelectorAll('[data-sample-asset]').forEach(x=>x.checked=el.checked);updateSampleCount();return;}if(el.matches('[data-catalog-filter]')){updateCatalogFilter(el.dataset.catalogFilter,el.value);render();return;}if(el.id==='catalog-record-date'){await chooseCatalog(catalog.selectedKey,el.value);return;}handleReferenceChange(el);if(el.matches('[data-selection]')){if(!canvasLibrary(state).some(a=>a.id===el.value)){el.checked=false;toast('该素材不属于当前商品品类，请重新选择');return;}const k=el.dataset.selection,id=el.value;if(k==='S'){state.selection.selling=state.selection.selling.filter(x=>x!==id);if(el.checked)state.selection.selling.push(id);}else state.selection[k==='H'?'hook':'cta']=id;persist();render();}if(el.matches('[data-duration]')){const r=active();r.parts[Number(el.dataset.duration)].duration=Number(el.value);touchRecipe(r);persist();render();}if(el.matches('[data-review]')){const r=active(),issues=recipeIssues(r,state.library,state.product,allSources());if(issues.length){el.checked=false;toast(issues[0]);return;}const n=Number(el.dataset.review);r.checks=r.checks.filter(x=>x!==n);if(el.checked)r.checks.push(n);persist();render();}if(el.id==='recipe-select'){applyRecipe(el.value);view.bulk=null;persist();render();}if(el.matches('[data-local-file]')){const f=el.files[0];if(!f)return;if(!f.type.startsWith('video/')){toast('请选择视频文件');return;}if(f.size>200*1024*1024){toast('本地视频限制200MB');return;}const s=source(el.dataset.localFile);if(!confirmReplacement(s))return;const key=uid();try{await storeFile(key,f);Object.assign(s,{rev:s.rev+1,url:'',fileKey:key,fileName:f.name,title:f.name,sourceKind:'local',duration:null,productId:null,stats:null,selectedContext:null,includedFields:[]});state.analyses[s.id]=emptyAnalysis();invalidateSource(s.id);fileUrls.set(key,URL.createObjectURL(f));persist();render();toast('已保存本机视频，请核对实际时长');}catch{toast('本地视频保存失败，请保留原件');}}
 if(el.id==='asset-media-input'){const files=[...el.files];el.value='';const a=state.library.find(x=>x.id===view.asset);if(!a)return;a.media=a.media||[];for(const f of files){const isImage=f.type.startsWith('image/');if(!isImage&&!f.type.startsWith('video/'))continue;if(f.size>25*1024*1024){toast(`${f.name} 超过25MB，请先压缩`);continue;}const key=uid();try{await storeFile(key,f);a.media.push({fileKey:key,kind:isImage?'image':'video',filename:f.name,size:f.size,addedAt:new Date().toISOString()});fileUrls.set(key,URL.createObjectURL(f));}catch{toast('素材保存失败');}}for(const k of ['title','adaptedText','adaptedVisual','factId','level']){const e2=$(`#asset-${k}`);if(e2)a[k]=e2.value.trim();}if($('#asset-adapted'))a.adapted=$('#asset-adapted').checked;if(a.adapted)a.adaptationProductKey=adaptationProductKey(state.product);persist();render();hydrateMedia();toast('素材已添加');return;}if(el.id==='restore-input'){const f=el.files[0];el.value='';if(f)await restoreBackup(f);return;}if(el.id==='import-analysis'){const f=el.files[0];if(!f)return;if(f.size>300000){toast('文本文件请小于300KB');return;}analysis().raw=(await f.text()).slice(0,60000);dirtyAnalysis();persist();render();toast('原文已导入，请填写并校对结构表');}});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;const action=b.dataset.action,id=b.dataset.id;if(action==='retry-product-image'){const frame=b.closest('.pd-image-frame'),img=frame?.querySelector('img');if(!img)return;try{const response=await fetch('catalog/product-images.json?t='+Date.now(),{cache:'no-store'});if(!response.ok)throw Error('图片缓存清单暂时不可用');const index=await response.json(),url=index[b.dataset.url]||b.dataset.url;frame.querySelector('.product-image-fallback').hidden=true;img.hidden=false;img.src=url+(url.includes('?')?'&':'?')+'retry='+Date.now();}catch(err){toast(err.message);}return;}if(action==='toggle-evidence'){view.evidenceOpen=!view.evidenceOpen;render();return;}
  if((action==='continue-project'&&view.step===0||action==='step'&&id==='1'&&view.step===0)&&state.candidatePicks?.length===1&&document.querySelector('.single-foot:not([hidden])')){
   document.querySelector('.single-foot [data-cq=add]').click();return;
  }
  if(action==='continue-project'){
   saveVisible();view.sampleOpen=false;view.handoff=false;
   view.step=projectNext(state).step;
   if(view.step===3)view.creativeCanvas=true;
   render();
   if(view.step===0){
    const focus=state.product?.asin||state.product?.sku?document.querySelector('#candidates-panel'):document.querySelector('#our-query');
    focus?.scrollIntoView({block:'start',behavior:'smooth'});
    if(focus?.id==='our-query')focus.focus({preventScroll:true});
   }
   return;
  }
  if(action==='copy-open-handoff'){const prompt=handoffText('prompt',id,state);reverseHistory?.track(source(id),state.product,prompt).catch(err=>toast('任务记录暂存失败：'+err.message));window.open('https://jimeng.jianying.com/ai-tool/generate','_blank','noopener');copy(prompt);return;}
  if(action==='save-reference'){const a=state.library.find(x=>x.id===view.asset);if(!a)return;const next={...a,title:$('#reference-title').value.trim(),categoryKey:$('#reference-category').value,confirmed:$('#reference-confirmed').checked};if(a.origin==='own'){next.text=$('#reference-own-text').value.trim();next.visual=$('#reference-own-visual').value.trim();}if(!next.title){toast('请填写素材标题');return;}if(next.confirmed){if(next.superseded){toast('该镜头已被新反解替换，请使用当前镜头');return;}if(next.origin==='own'&&(!next.text||!next.visual)){toast('先填写我方文案与画面构想，再确认可用');return;}if(next.categoryKey==='unknown'){toast('请先选择明确的素材品类');return;}if(next.sourceId){const src=allSources().find(x=>x.id===next.sourceId);const issues=validateSegment(next,src);if(issues.length){toast(issues[0]);return;}}}Object.assign(a,next,{rev:a.rev+1});state.recipes.forEach(r=>r.checks=[]);persist();render();toast('参考素材已保存，已有组合需同步版本');return;}
  if(action==='catalog-play-video'){openVideoPreview({url:b.dataset.videoUrl,poster:b.dataset.videoPoster,title:b.dataset.videoTitle});return;}
  if(action==='open-sample'){saveVisible();view.samplePreviousStep=view.step;view.step=1;view.sampleOpen=true;sampleTab='overview';render();if(!sample){try{const response=await fetch('samples/7709047852214799638/analysis.json');if(!response.ok)throw Error('样本读取失败');sample=await response.json();sampleSelected=sample.assets.map(a=>a.id);render();}catch(e){view.sampleOpen=false;render();toast(e.message);}}return;}
  if(action==='close-sample'){view.sampleOpen=false;view.step=view.samplePreviousStep??1;render();return;}
  if(action==='sample-tab'){sampleTab=id;render();return;}
  if(action==='sample-seek'){const shot=sample.shots.find(x=>x.id===id);if(shot)seekSample(shot.start,shot.end);return;}
  if(action==='sample-range'){const [i,j]=id.split(':').map(Number),range=sample.assets[i]?.ranges[j];if(range)seekSample(range.start,range.end);return;}
  if(action==='sample-import'){importSample();return;}

  if(action==='catalog-layout'){catalog.layout=id==='table'?'table':'cards';try{localStorage.setItem('meiying-catalog-layout',catalog.layout);}catch{}if($('#catalog-results'))$('#catalog-results').innerHTML=renderCatalogResults();return;}
  if(action==='catalog-decompose'){await applyCatalogBatch([{key:id,date:catalogRecordDate(id)}]);return;}
  if(action==='catalog-batch-decompose'){await applyCatalogBatch(catalog.selectedProducts);return;}
  if(action==='catalog-clear-selection'){catalog.selectedProducts=[];state.catalogSelections=[];persist();syncCatalogSelection();return;}
  if(action==='catalog-select'){view.showReferenceDetails=true;await chooseCatalog(id,catalogRecordDate(id));return;}
  if(action==='catalog-page'){catalog.page=Math.max(0,catalog.page+Number(id));$('#catalog-results').innerHTML=renderCatalogResults();return;}
  if(action==='catalog-reset'){catalog.filters={kind:'daily',query:'',category:'',sub:'',leaf:'',site:'',date:''};catalog.page=0;render();return;}
  if(action==='apply-reference'){applyReference();return;}
  if(action==='info-all'||action==='info-none'){state.referenceSelection.fields=action==='info-all'?[...new Set([...DEFAULT_INFO_FIELDS,'商品价格','运费','品牌','上架时间'])]:[];persist();render();return;}
  if(action==='library-tab'){saveVisible();view.step=2;view.libraryTab=id;view.sampleOpen=false;view.preview=null;render();return;}
  if(action==='step'){saveVisible();view.sampleOpen=false;if(id==='2'&&view.step!==2)view.libraryTab='assets';view.step=Number(id);view.flowBoard=view.step===4&&!!state.canvasCreation?.segmentMatches?.length&&!state.canvasCreation?.approvedHash;if(view.step===1&&source()?.enabled===false)view.video=state.sources.find(s=>s.enabled!==false)?.id||'V01';if(view.step===3)view.creativeCanvas=true;if(view.step===3&&!state.selection.hook){const f=k=>categoryLibrary(state.library,state.product,allSources(),state.analysisRecords||{}).find(a=>a.kind===k&&a.confirmed&&a.origin!=='demo');const h=f('H'),s=f('S'),c=f('C');state.selection={hook:h?h.id:'',selling:s?[s.id]:[],cta:c?c.id:''};persist();}view.preview=null;render();}
  if(action==='video'){if(!state.sources.some(s=>s.id===id&&s.enabled!==false)||id===view.video)return;saveVisible();view.video=id;render();}
  if(action==='save-source')saveSource(id);
  if(action==='save-batch'){state.batch=$('#batch-name').value.trim()||'三视频素材研究';persist();toast('批次已保存');}
  if(action==='fresh-analysis'){if(!confirm('清空当前拆解表并开始真实分析？已入库的演示素材保留。'))return;state.analyses[view.video]=emptyAnalysis();invalidateSource(view.video);persist();render();}
  if(action==='pick-video'){
   const {id,url,productId,productTitle}=b.dataset;
   if(!b.checked)return;
   state.candidatePicks=[{id,url,productId,title:productTitle}];persist();
   document.querySelectorAll('.cand-video').forEach(el=>el.classList.toggle('is-picked',el.contains(b)));
   const foot=document.querySelector('.single-foot');
   foot.hidden=false;foot.querySelector('#cand-count').textContent='1';
   foot.querySelector('[data-video-selected]').textContent=id;
   foot.querySelector('[data-action="go-decompose"]').disabled=false;
   return;
  }
  if(e.target.closest('.pickbox'))return;
  if(b.dataset.action==='preview-candidate'&&b.tagName==='FIGURE'){if(e.target.closest('video,.video-playback-actions'))return;const box=b;const base=box.dataset.url,cover=box.dataset.cover||'';const old=box.querySelector('video');if(old){old.remove();box.classList.remove('playing');return;}box.classList.add('playing');const v=document.createElement('video');v.controls=true;v.autoplay=true;v.playsInline=true;v.addEventListener('loadedmetadata',()=>rememberVideoDuration(base,v.duration));v.src=base;if(cover)v.poster=cover;v.addEventListener('error',()=>{box.classList.remove('playing');box.classList.add('play-failed');let tip=box.querySelector('.play-tip');if(!tip){tip=document.createElement('span');tip.className='play-tip';tip.textContent='暂时不能预览，请核对原片链接';box.appendChild(tip);}});box.insertBefore(v,box.firstChild);return;}
  if(b.dataset.action==='go-decompose'){
 const picks=filterCandidatePicks(state.product,state.candidatePicks||[]);if(picks.length!==1){toast(state.candidatePicks?.length?'已选视频与当前商品类型或来源不一致，请重新核对；未清空你的选择':'请选择一条参考视频');return;}
 saveVisible();const oldSources=allSources();state.referenceSources=oldSources.filter(s=>!picks.some(p=>p.url===s.url));
 state.sources=picks.map((p,i)=>{const old=oldSources.find(s=>s.url===p.url);if(old)return {...old,enabled:true,slot:i+1};const hit=candidateById(p.id);return {id:`CAND-${p.id}`,rev:1,slot:i+1,title:hit?.item.title||p.title||'候选视频',url:p.url,productId:hit?.item.productId||p.productId||'',sourceKind:'candidate',enabled:true,duration:null};});
 state.sources.forEach(s=>state.analyses[s.id] ||= emptyAnalysis());state.batchProducts=state.sources.map(s=>({key:s.id}));view.step=1;view.video=state.sources[0].id;view.handoff=false;persist();render();toast(`已带入${picks.length}条视频，请复制指令到即梦反解后回填`);return;}

    if(action==='pick-spu'){pickOurProduct(b.dataset.id,b.dataset.exactAsin||'',b.dataset.site,b.dataset.sku);return;}
   if(action==='set-main-image'){const idx=Number(b.dataset.index)||0;const imgs=state.product.images||[];if(idx>0&&idx<imgs.length){state.product.images=[imgs[idx],...imgs.filter((_,i)=>i!==idx)];state.product.rev=(state.product.rev||0)+1;persist();render();toast('已设为主图');}return;}
   if(action==='toggle-product-detail'){state.ourDetail=!state.ourDetail;persist();render();return;}
   if(action==='use-image-asset'){const url=b.dataset.url||'';const idx=Number(b.dataset.index)||0;if(!url)return;const owner=JSON.stringify([state.product.asin,state.product.market]);const response=await fetch(cachedProductImage(url)||url);if(!response.ok)throw Error('图片暂时不可用，请先重试加载');const blob=await response.blob();try{const decoded=await createImageBitmap(blob);decoded.close();}catch{throw Error('图片源没有返回有效图片，请先同步产品图库');}const file=new File([blob],`product-${idx+1}.webp`,{type:blob.type.startsWith('image/')?blob.type:'image/webp'});const serverMedia=await uploadWorkflow(file);if(JSON.stringify([state.product.asin,state.product.market])!==owner)throw Error('当前商品已切换，图片未写入其他商品素材库');const id=nextAssetId('S');state.library.push({id,rev:1,kind:'S',categoryKey:categoryOfProduct(state.product).id,createdForProduct:clone(state.product),title:`产品图${idx+1}`,text:`产品图素材：${state.product.name}`,visual:'静态产品图，适合产品定格或细节展示',origin:'own',confirmed:true,adapted:true,adaptedText:`产品图素材：${state.product.name}`,adaptedVisual:'',factId:'',tag:'B4美好呈现',level:'未分级',audience:'',buyingPoint:'',reason:'来自 DTC 产品图库',sourceId:null,media:[{kind:'image',filename:file.name,size:file.size,sourceUrl:url,serverMedia}]});persist();render();toast(`已加入素材库（${id}）`);return;}
   if(action==='use-fact-asset'){const fact=(state.product.facts||[]).find(x=>x.id===b.dataset.id);if(!fact||!fact.text)return;const id=nextAssetId('S');state.library.push({id,rev:1,kind:'S',categoryKey:categoryOfProduct(state.product).id,createdForProduct:clone(state.product),title:fact.text.slice(0,18),text:fact.text,visual:'',origin:'own',confirmed:true,adapted:true,adaptedText:fact.text,adaptedVisual:'',factId:fact.id,tag:'B1使用场景',level:'未分级',audience:'',buyingPoint:'',reason:'来自我方产品资料',sourceId:null});persist();render();toast(`已加入卖点素材（${id}）`);return;}
    if(action==='our-more'){state.ourLimit=(Number(state.ourLimit)||8)>8?8:999;persist();render();return;}
  if(action==='cand-page'){state.candPage=Math.max(1,Number(b.dataset.page)||1);persist();render();const panel=document.querySelector('#candidates-panel');if(panel)panel.scrollIntoView({block:'start',behavior:'smooth'});return;}
  if(action==='cand-window'){state.candWindow=b.dataset.window||'all';state.candPage=1;persist();render();return;}
  if(action==='our-cat'){state.ourQuery='';state.ourCategory=id;persist();render();return;}
  if(action==='pick-our-product'){const parts=String(id||'').split('::');pickOurProduct(parts[0],parts[1],b.dataset.site,b.dataset.sku);return;}
 if(action==='download-queue'){const queue=buildQueue(filterCandidatePicks(state.product,state.candidatePicks||[]),state.product.ourPick||{});if(!queue.count){toast('先勾选候选视频');return;}download(`反解队列-${queue.count}条.json`,JSON.stringify(queue,null,2),'application/json');toast(`已导出${queue.count}条反解队列`);return;}
 if(action==='clear-queue'){
  state.candidatePicks=[];persist();
  for(const el of document.querySelectorAll('.cand-video.is-picked')){el.classList.remove('is-picked');el.querySelector('input').checked=false;}
  document.querySelector('.single-foot').hidden=true;return;
 }
 if(action==='load-reverse'){loadReverseBatch();return;}
 if(action==='auto-decompose'){autoDecompose();return;}
 if(action==='manual-handoff'){view.handoff=true;persist();render();return;}
 if(action==='workflow-center'){showWorkflow();return;}
 if(action==='adapt-batch'){adaptBatch();return;}
 if(action==='own-new'){const kind=['H','S','C'].includes(id)?id:'H';const asset={id:nextAssetId(kind),rev:1,kind,categoryKey:categoryOfProduct(state.product).id,createdForProduct:clone(state.product),title:kind==='H'?'我方原创钩子':kind==='C'?'我方原创收尾':'我方产品卖点',text:'',translation:'',visual:'',origin:'own',confirmed:false,adapted:false,adaptedText:'',adaptedVisual:'',factId:'',sourceId:null,media:[],level:'未分级'};state.library.push(asset);view.libraryKind=kind;view.asset=asset.id;persist();render();toast('已新增我方表达，不归到原片，请填写文案、画面并确认适配');return;}
 if(action==='seed-own'){seedOwnAssets();return;}
 if(action==='translate-batch'){translateBatch();return;}
 if(action==='voiceover-local'){localVoiceover();return;}
 if(action==='render-owned'){renderOwned();return;}
 if(action==='generate-video'){generationHandoff();return;}
 if(action==='attach-product-image'){attachProductImage();return;}
 if(action==='return-video'){document.querySelector('#return-video-input')?.click();return;}
    if(action==='repair-reverse-format'){const raw=state.handoffDrafts?.[id]||state.analyses?.[id]?.raw||'';await copy(formatRepairPrompt(raw));return;}
    if(action==='parse-raw'||action==='handoff-parse'){const sid=action==='handoff-parse'?id:view.video;const src=source(sid);if(!src){toast('没有找到来源视频');return;}const pasteArea=document.querySelector(`[data-handoff-raw="${sid}"]`);const rawArea=(action==='handoff-parse'?pasteArea:document.querySelector('[data-analysis-field="raw"]'))||pasteArea;const raw=(rawArea&&rawArea.value)||((state.analyses[sid]||{}).raw)||'';try{const result=extractAnalysisResult(raw),parsed=result.analysis;const vid=String(src.url||'').split('/').pop().replace(/\.mp4.*$/,'');const res=importReverseBatch(state,{videos:[{videoId:vid,url:src.url,title:src.title,raw,importWarnings:result.warnings,analysis:parsed,sourceId:src.id,sourceRev:src.rev}]});state=res.state;state.analyses[sid].importWarnings=result.warnings;state.handoffDrafts||={};delete state.handoffDrafts[sid];if(state.handoffImportErrors)delete state.handoffImportErrors[sid];view.video=sid;view.handoff=false;persist();render();toast(`已回填 ${sid}：${(parsed.segments||[]).length} 个镜头，素材库新增 ${res.added} 条${result.warnings.length?"（已兼容格式，原文保留）":""}`);}catch(e){const message=String(e.message||e);state.handoffDrafts||={};state.handoffDrafts[sid]=raw;state.handoffImportErrors||={};state.handoffImportErrors[sid]=message;startRepair(state,sid,raw);persist();document.querySelectorAll('[data-import-feedback]').forEach(x=>x.remove());if(rawArea)(rawArea.closest('label')||rawArea).insertAdjacentHTML('afterend',renderImportFeedback(sid,message,state));toast('尚未回填，原因已显示在输入框下方，原文已保留');}return;}
if(action==='handoff-close'){view.handoff=false;persist();render();return;}
  if(action==='auto-run'){autoDecompose();return;}
  if(action==='copy-handoff'){const text=handoffText(b.dataset.kind,b.dataset.id,state);if(b.dataset.kind==='prompt')reverseHistory?.track(source(b.dataset.id),state.product,text).catch(err=>toast('任务记录暂存失败：'+err.message));copy(text);return;}
  if(action==='demo-one'){if(analysis().segments.length&&!confirm('替换当前拆解表为演示内容？旧素材不删除。'))return;state.analyses[view.video]=demoAnalysis(Math.max(0,state.sources.findIndex(s=>s.id===view.video))%3);invalidateSource(view.video);persist();render();toast('已载入演示，不代表原片反解');}
  if(action==='demo-all'){if(!confirm('替换三份拆解表并新增演示素材与两套脚本？已有产品、素材与脚本保留。'))return;for(let i=0;i<3;i++){const sid=`V0${i+1}`;if(source(sid).enabled===false)continue;state.analyses[sid]=demoAnalysis(i);state.analyses[sid].segments.forEach(s=>bankAsset(s,state.analyses[sid],source(sid)));}const hs=state.library.filter(a=>a.kind==='H'&&a.origin==='demo'),ss=state.library.filter(a=>a.kind==='S'&&a.origin==='demo');if(hs.length>=2&&ss.length>=4){createCurrent({hook:hs[0].id,selling:ss.slice(0,3).map(a=>a.id),cta:'C00'},'示例01 · 功能钩子＋卖点123');createCurrent({hook:hs[1].id,selling:ss.slice(1,4).map(a=>a.id),cta:'C00'},'示例02 · 场景钩子＋卖点234');}view.step=3;persist();render();toast('演示流程已建立，演示来源不能标记制作就绪');}
  if(action==='add-segment'){saveVisible();analysis().segments.push(newSegment(id));dirtyAnalysis();persist();render();}
  if(action==='remove-segment'){analysis().segments=analysis().segments.filter(s=>s.key!==id);dirtyAnalysis();persist();render();}
  if(action==='save-analysis'){saveVisible();toast('已保存，尚未确认入库');}
  if(action==='archive'){if(source()?.enabled===false){toast('这条视频未加入批次');return;}archiveSegments();}
  if(action==='copy-analysis')copy(analysisPrompt());
  if(action==='library-kind'){view.libraryKind=id;view.asset=null;render();}
  if(action==='edit-asset'){view.asset=id;render();}
  if(action==='close-asset'){view.asset=null;render();}
  if(action==='save-asset')saveAsset();
  if(action==='preview'){const a=state.library.find(a=>a.id===id);if(!a?.sourceId){toast('我方自有收尾，无原片');return;}if(a.origin==='demo')toast('演示时间点不是原片观察结果，仅预览来源');view.preview=id;render();}
  if(action==='close-preview'){view.preview=null;render();}
  if(action==='save-product')saveProduct();
  if(action==='toggle-product'){view.showProduct=!view.showProduct;render();}
  if(action==='new-recipe'){if(createCurrent())toast('新组合已保存');view.bulk=null;render();}
  if(action==='save-recipe-name'){if(active()){active().name=$('#recipe-name').value.trim()||active().name;persist();toast('名称已保存');}}
  if(action==='switch-recipe'){applyRecipe(id);persist();render();}
  if(action==='move'){const r=active(),i=Number(id),j=i+Number(b.dataset.direction);if(i>0&&i<r.parts.length-1&&j>0&&j<r.parts.length-1){[r.parts[i],r.parts[j]]=[r.parts[j],r.parts[i]];touchRecipe(r);applyRecipe(r.id);persist();render();}}
  if(action==='remove-part'){const r=active();if(r.parts[Number(id)]?.asset.kind==='S'){r.parts.splice(Number(id),1);touchRecipe(r);applyRecipe(r.id);persist();render();}}
  if(action==='clone-recipe'){const r=clone(active());r.id=uid();r.name+=' · 副本';r.rev=1;r.checks=[];r.integrated=null;for(const key of ['assessment','productionRequest','productionPaste','lastParsedAssessmentRaw','segmentPlan','planFingerprint','mixResult','productionFocus'])delete r[key];r.pendingClipReturns=[];r.mixSelection={};r.mixContinuity=false;state.recipes.push(r);applyRecipe(r.id);persist();render();}
  if(action==='sync-recipe'){const r=active();r.parts=r.parts.map(p=>({...p,asset:clone(canvasLibrary(state).find(a=>a.id===p.asset.id)||p.asset)}));r.productRev=state.product.rev;r.productSnapshot=clone(state.product);touchRecipe(r);persist();render();toast('版本已同步，整合稿与检查已失效');}
  if(action==='compare'){view.compare=!view.compare;render();}
  if(action==='bulk-preview'){const hs=[...document.querySelectorAll('[data-bulk-h]:checked')].map(x=>x.value),cs=[...document.querySelectorAll('[data-bulk-c]:checked')].map(x=>x.value),groups=[$('#group-a').value,$('#group-b').value].map(x=>x.split(/[\s,，]+/).filter(Boolean));view.bulk=combinationPreview(hs,groups,cs);render();if(!view.bulk.length)toast('请选择钩子、收尾并填写卖点组');}
  if(action==='bulk-create'){const items=[...document.querySelectorAll('[data-bulk-result]:checked')].map(x=>view.bulk[Number(x.value)]);if(!items.length){toast('请勾选预览组合');return;}for(const s of items)createCurrent(s);view.bulk=null;persist();render();}
  if(action==='integrate')integrate();
  if(action==='delivery-tab'){saveVisible();view.deliveryTab=id;render();}
  if(action==='copy-prompt'){saveVisible();const r=active(),issues=r?recipeIssues(r,state.library,state.product,allSources()):['请先整合脚本'];if(issues.length)toast(issues[0]);else if(r.integrated?.status==='adapted_draft')copy(r.integrated.prompt);else toast('请先完成我方适配并重新整合');}
  if(action==='copy-voiceover'){saveVisible();if(active()?.integrated)copy(active().integrated.voiceover);else toast('请先整合脚本');}
  if(action==='copy-en-voiceover'){const r=active();if(!r?.integrated)toast('请先整合脚本');else{const data=languageExport(r,r.productSnapshot);copy(data.shots.map(s=>s.en.text||s.zh.text).join('\n'));}}
  if(action==='export-srt')exportSrt();
  if(action==='export-csv')exportCsv();
  if(action==='export-langs')exportLangs('json');
  if(action==='export-langs-md')exportLangs('md');  if(action==='export')exportPack(id||'json');
  if(action==='backup')exportPack('json',true);

  if(action==='remove-media'){const a=state.library.find(x=>x.id===view.asset);if(a){a.media=(a.media||[]).filter(m=>m.fileKey!==el.dataset.id);persist();render();}return;}if(action==='reset-demo')resetDemo();
});
try{const response=await fetch('kalodata-snapshot.json');if(!response.ok)throw Error('数据快照无法读取');snapshot=await response.json();const seen=new Set();for(const r of snapshot.rows)for(let i=1;i<=3;i++){const url=r[`成交金额最高视频${i}`];if(/^https:\/\/live\.kalowave\.cn\/video\/\d+\.mp4$/.test(url)&&!seen.has(url)){candidates.push({url,title:r['商品名称'],productId:r['商品ID'],rank:i,stats:{date:r['统计时间'],gmv:r['成交金额'],sales:r['销量'],videoGmv:r['视频成交'],site:r['国家站点']}});seen.add(url);}}const stored=loadState();state=stored?.schema===2&&Array.isArray(stored.sources)?stored:newState();rebaseMedia(state);view.creativeCanvas=!!state.workspaceCanvasMode;if(Number.isInteger(state.workspaceStep)&&state.workspaceStep>=0&&state.workspaceStep<=5)view.step=state.workspaceStep;if(new URLSearchParams(location.search).get('library')==='videos'){view.step=2;view.libraryTab='videos';}if(state.sources.some(s=>s.id===state.workspaceVideo))view.video=state.workspaceVideo;state.candidatePicks=filterCandidatePicks(state.product,state.candidatePicks||[]);migrateReverseReview(state);migrateAdaptationPolicy(state);syncCategoryState(state);if(state.product?.ourPick&&!state.product.contextIsolationVersion)state.product.requiresContextReview=true;
for(const s of (state.sources||[])){const a=state.analyses&&state.analyses[s.id];if(a&&s.sourceKind==='reverse'&&(a.origin==='manual'||!a.origin)){a.origin='reverse';if(!a.product)a.product=(state.product.ourPick&&state.product.ourPick.spuTitle)||state.product.name||'';if(!a.category)a.category=(state.product.ourPick&&state.product.ourPick.category)||a.category||'';}};state.referenceSelection ||= {productId:snapshot.rows[0]['商品ID'],fields:[...DEFAULT_INFO_FIELDS],videoSlots:[1,2,3],durations:{}};if(state.referenceRow)snapshot.rows=[state.referenceRow,...snapshot.rows.filter(r=>r['商品ID']!==state.referenceRow['商品ID'])];persist();render();setupWorkflow();openScriptLink().catch(error=>toast(error.message));initCatalog(state.referenceSelection).then(()=>{catalog.selectedProducts=state.catalogSelections||[];if(!state.sources.some(s=>s.id===view.video&&s.enabled!==false))view.video=state.sources.find(s=>s.enabled!==false)?.id;render();}).catch(e=>{catalog.error=e.message;render();});}catch(e){$('#app').textContent=`工作台暂时无法打开：${e.message}。请通过本机预览地址访问。`;}

function handleReferenceChange(el){
 const selection=state.referenceSelection;
 if(el.id==='reference-product'){const row=snapshot.rows.find(r=>r['商品ID']===el.value);selection.productId=el.value;selection.videoSlots=[1,2,3].filter(i=>row[`成交金额最高视频${i}`]);selection.durations={};persist();render();}
 if(el.matches('[data-info-fields]')){const keys=el.dataset.infoFields.split('|');selection.fields=selection.fields.filter(k=>!keys.includes(k));if(el.checked)selection.fields.push(...keys);persist();updateReferenceCounts();}
 if(el.matches('[data-reference-video]')){const i=Number(el.dataset.referenceVideo);selection.videoSlots=selection.videoSlots.filter(x=>x!==i);if(el.checked)selection.videoSlots.push(i);selection.videoSlots.sort();persist();updateReferenceCounts();}
 if(el.matches('[data-reference-duration]')){selection.durations ||= {};selection.durations[el.dataset.referenceDuration]=el.value;persist();}
}
function updateReferenceCounts(){const sel=state.referenceSelection;if($('#selected-info-count'))$('#selected-info-count').textContent=sel.fields.length;if($('#selection-summary-count'))$('#selection-summary-count').textContent=`${sel.fields.length}个字段 · ${sel.videoSlots.length}条视频`;}
function applyReference(){
 const selection=state.referenceSelection,row=snapshot.rows.find(r=>r['商品ID']===selection.productId),slots=productVideoSlots(row,selection.videoSlots);
 if(!slots.some(s=>s.enabled)){toast('请至少勾选一个可用视频');return;}
 if(state.sources.some(s=>analysis(s.id)?.segments.length||state.library.some(a=>a.sourceId===s.id))&&!confirm('将所选商品视频放入批次，并清空三份当前拆解表。原素材和脚本保留旧版本、提示重新检查。继续？'))return;
 const context=selectedProductContext(row,selection.fields);
 state.sources=slots.map((s,i)=>({...s,rev:(state.sources[i]?.rev||0)+1,duration:selection.durations?.[s.slot]?Number(selection.durations[s.slot]):null,selectedContext:clone(context),includedFields:[...selection.fields],dataKind:selection.kind||'daily'}));
 state.sources.forEach(s=>{state.analyses[s.id]=emptyAnalysis();invalidateSource(s.id);});view.video=state.sources.find(s=>s.enabled).id;view.step=1;persist();render();toast(`已带入${selection.fields.length}个字段、${slots.filter(s=>s.enabled).length}条同商品视频`);
}

let catalogRequest=0;
async function chooseCatalog(key,date){
 const request=++catalogRequest;catalog.loading=true;catalog.error='';render();
 try{const {row,entry}=await loadCatalogRecord(key,date);if(request!==catalogRequest)return;
  catalog.selectedKey=key;catalog.loading=false;
  state.referenceRow=clone(row);snapshot.rows=[row,...snapshot.rows.filter(r=>r['商品ID']!==row['商品ID'])];
  Object.assign(state.referenceSelection,{productId:row['商品ID'],catalogKey:key,kind:entry.kind,recordDate:row['统计时间'],videoSlots:[1,2,3].filter(i=>row[`成交金额最高视频${i}`]),durations:{}});
  persist();render();toast('已选择商品记录，可勾选信息和三个视频');return true;
 }catch(e){if(request!==catalogRequest)return;catalog.loading=false;catalog.error=e.message;render();toast(e.message);return false;}
}

function updateSampleCount(){if($('#sample-selected-count'))$('#sample-selected-count').textContent=sampleSelected.length;if($('#sample-select-all'))$('#sample-select-all').checked=sampleSelected.length===sample.assets.length;}
function seekSample(start,end){const player=$('#sample-player');if(!player)return;player.currentTime=start;player.ontimeupdate=()=>{if(player.currentTime>=end)player.pause();};const play=player.play();if(play?.catch)play.catch(()=>toast('原片暂时无法播放，请打开原链接核对；时间点仍保留'));}
function importSample(){if(!sampleSelected.length){toast('请先勾选素材');return;}const {source:src,assets}=sampleToAssets(sample,sampleSelected);state.referenceSources ||= [];if(!state.referenceSources.some(x=>x.id===src.id))state.referenceSources.push(src);state.analysisRecords ||= {};state.analysisRecords[`sample:${sample.source.video_id}:v1`]={source:'user_provided_jimeng_analysis',record:sample,savedAt:new Date().toISOString()};let added=0;for(const a of assets){if(state.library.some(x=>x.id===a.id))continue;state.library.push(a);added++;}persist();view.sampleOpen=false;view.step=2;view.libraryKind=assets[0].kind;view.libraryQuery='';render();toast(added?`已保存${added}个待校对候选，尚未适配我方产品`:'所选素材已在库中，保留已有适配与检查，不重复覆盖');}

document.addEventListener('catalog-details-ready',()=>{if(view.step===0&&!view.sampleOpen&&$('#catalog-results'))$('#catalog-results').innerHTML=renderCatalogResults();});
document.addEventListener('error',event=>{const img=event.target;if(img?.matches?.('img[data-product-image]')){img.hidden=true;img.closest('.product-cover')?.querySelector('.cover-fallback')?.removeAttribute('hidden');}},true);

document.addEventListener('play',event=>{const player=event.target;if(player?.tagName!=='VIDEO')return;document.querySelectorAll('video').forEach(video=>{if(video!==player&&!video.paused)video.pause();});},true);
document.addEventListener('error',event=>{const player=event.target;if(player?.matches?.('video[data-catalog-video]')){const status=player.parentElement.querySelector('[data-video-status]');if(status){status.hidden=false;status.textContent='原视频暂不可用，请打开原链接核对';}}if(player?.matches?.('.table-video-poster img')){player.hidden=true;}},true);

function syncCatalogSelection(){
 document.querySelectorAll('[data-catalog-choice]').forEach(el=>{const checked=catalog.selectedProducts.some(p=>p.key===el.dataset.catalogChoice);el.checked=checked;el.closest('[data-product-key]')?.classList.toggle('is-selected',checked);el.nextElementSibling.textContent=checked?'已选择':'选择商品';});
 const count=$('#catalog-selection-count');if(count)count.textContent=`已勾选 ${catalog.selectedProducts.length} 个商品（可跨页、跨筛选）`;
 const enter=$('[data-action="catalog-batch-decompose"]');if(enter)enter.disabled=!catalog.selectedProducts.length;
}
function toggleCatalogProduct(key,checked){
 catalog.selectedProducts=catalog.selectedProducts.filter(p=>p.key!==key);
 if(checked){const entry=catalog.manifest.entries.find(e=>e.key===key);catalog.selectedProducts.push({key,date:catalogRecordDate(key)});}
 state.catalogSelections=clone(catalog.selectedProducts);persist();syncCatalogSelection();
}
async function applyCatalogBatch(selections){
 if(!selections.length){toast('请先勾选商品');return;}
 const button=$('[data-action="catalog-batch-decompose"]');if(button)button.disabled=true;
 try{
  saveVisible();const records=await Promise.all(selections.map(s=>loadCatalogRecord(s.key,s.date)));
  const previous=allSources(),sources=batchSources(records,previous,state.referenceSelection.fields);
  if(!sources.some(s=>s.enabled)){toast('所选商品没有可用视频');return;}
  // Keep previous source records and analyses so switching batches never discards work.
  state.referenceSources=previous.filter(s=>!sources.some(n=>n.id===s.id));
  state.sources=sources;state.batchProducts=clone(selections);
  sources.forEach(s=>state.analyses[s.id] ||= emptyAnalysis());
  view.video=sources.find(s=>s.enabled).id;view.step=1;persist();render();toast(`已并列带入${records.length}个商品、${sources.filter(s=>s.enabled).length}条视频`);
 }catch(e){toast(`批次读取失败：${e.message}，请重试`);}finally{if(button?.isConnected)button.disabled=!catalog.selectedProducts.length;}
}

function catalogRecordDate(key){const entry=catalog.manifest.entries.find(e=>e.key===key);return catalog.filters.date||aggregateEntry(entry,catalog.filters)?.observationDate||entry.latest;}

document.addEventListener('error',event=>{const img=event.target;if(img?.matches?.('img[data-product-gallery-image]')){img.hidden=true;const frame=img.closest('.pd-image-frame');if(frame)frame.querySelector('.product-image-fallback').hidden=false;const thumb=img.closest('.our-thumb');if(thumb)thumb.querySelector('.our-thumb-error').hidden=false;}if(img?.matches?.('img[data-our-product-image]')){img.hidden=true;img.closest('.our-product-image')?.querySelector('.our-image-fallback')?.removeAttribute('hidden');}},true);

function restoreHistory(record){
 const payload=historyImportPayload(record);const known=allSources().find(x=>x.historyRecordId===record.id);
 if(known){view.video=known.id;if(!state.sources.some(x=>x.id===known.id)){state.referenceSources=state.referenceSources.filter(x=>x.id!==known.id);state.sources.push(known);}known.enabled=true;view.step=1;view.handoff=false;persist();render();return;}
 saveVisible();state.sources.push(payload.source);const result=importReverseBatch(state,{videos:[payload.video]});state=result.state;view.video=payload.source.id;view.step=1;view.handoff=false;persist();render();toast('历史参考解析已复用；我方商品保持当前选择，来源仍需校对');
}
function resumeHistory(record){
 const current=ownProductSnapshot(state.product);if(record.ourProduct?.key&&current?.key!==record.ourProduct.key)throw Error('此任务属于 '+(record.ourProduct.asin||record.ourProduct.sku)+' '+record.ourProduct.market+'，请先选择对应我方商品再回填，避免记到其他商品。');
 let src=allSources().find(x=>x.url===record.video.url);if(!src){src={...clone(record.sourceSnapshot),id:'REQ-'+record.id,enabled:true};state.sources.push(src);}else if(!state.sources.some(x=>x.id===src.id)){state.referenceSources=state.referenceSources.filter(x=>x.id!==src.id);state.sources.push(src);}src.enabled=true;state.analyses[src.id]||=emptyAnalysis();view.video=src.id;view.step=1;view.handoff=true;persist();render();
}
function setupWorkflow(){unifiedLibrary=installSharedLibrary({getState:()=>state,persist,refresh:()=>render(),toast,imageUrl:url=>cachedProductImage(url)||url,mediaUrl:id=>BRIDGE+'/api/media/'+id,request:async(path,options={})=>{const r=await fetch(BRIDGE+path,{...options,headers:{'Content-Type':'application/json',...options.headers}}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'素材库服务请求失败');return d;},upload:async file=>{if(!/^(image|video|audio)\//.test(file.type)||file.size>200*1024*1024)throw Error('请选择200MB以内的媒体');const r=await fetch(BRIDGE+'/api/media',{method:'POST',headers:{'Content-Type':file.type,'X-File-Type':file.type,'X-File-Name':encodeURIComponent(file.name)},body:file}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'上传失败');return d.media.id;}});if(view.step===2)queueMicrotask(render);workbenchCanvas=installWorkbenchCanvas({getState:()=>state,toast,mode:value=>{saveVisible();view.creativeCanvas=value;persist();render();},edit:()=>{view.step=3;view.creativeCanvas=true;persist();render();},
 production:()=>{if(!state.canvasCreation?.approvedHash){toast('请先确认当前稿');return;}view.step=5;view.creativeCanvas=false;persist();render();window.scrollTo(0,0);},
 apply:(next,adopt,submitted,flowBoard)=>{
  state=next;
  if(submitted||adopt||flowBoard){view.flowBoard=!!flowBoard;state.legacyAssessment=!!adopt;view.step=4;view.creativeCanvas=false;}
  persist();
  if(submitted||adopt||flowBoard){render();window.scrollTo(0,0);}
  else if(view.step===4&&document.querySelector('[data-generation]'))render();
 }});workbenchCanvas.mount();reverseHistory=installReverseHistory({getState:()=>state,toast,restore:restoreHistory,resume:resumeHistory});installRepairAssistant({getState:()=>state,persist,copy,toast,apply:(sid,raw,result)=>{const src=source(sid);if(!src)throw Error('视频来源不存在');const vid=String(src.url||'').split('/').pop().replace(/\.mp4.*$/,'');const res=importReverseBatch(state,{videos:[{videoId:vid,url:src.url,title:src.title,raw,importWarnings:result.warnings,analysis:result.analysis,sourceId:src.id,sourceRev:src.rev}]});state=res.state;state.analyses[sid].importWarnings=[...result.warnings,'格式修复助手已校验；仅修复格式，观察内容仍须人工核对'];if(state.handoffDrafts)delete state.handoffDrafts[sid];if(state.handoffImportErrors)delete state.handoffImportErrors[sid];view.video=sid;view.handoff=false;persist();render();toast('修正版已回填，请对照原片核对镜头，未自动批准入库');}});installSellingPlan({getState:()=>state,persist,render,toast,prepare:()=>{const r=createCurrent();if(r)integrate();}});installCanvasStudio({getState:()=>state,persist,render,toast});installCanvasPorts({getState:()=>state,persist,render,toast});installSellingMatching({getState:()=>state,persist,render,toast});installProduction({getState:()=>state,active,persist,render,copy,toast,selectRecipe:id=>{applyRecipe(id);persist();},navigate:step=>{saveVisible();view.step=step;render();},tasks:showWorkflow});installWorkflow({getState:()=>state,toast,saveVisible,loadFile,
 reverse:results=>{const imported=applyReverseBatch(batchFromResults(results),false);if(!imported)throw Error('自动回填未完成，请在任务中心核对原来源后重新导入');return imported;},
 adapt:applyAdapted,
 mix:acceptMixJob,
 translation:job=>{const r=matchingRecipe(job);r.integrated.translations=job.result.translations;r.integrated.translationMethod=job.result.method;r.checks=[];persist();render();toast('翻译草稿已回传，请逐镜校对');},
 audio:job=>{const r=matchingRecipe(job);r.audioMedia={...job.result.media,url:workflowBase()+job.result.audioUrl,duration:job.result.duration,scriptHash:job.payload.scriptHash};if(r.returnedVideo)r.returnedVideo.reviewed=false;r.checks=[];persist();render();toast(job.result.warning||'本地配音已回传，请试听');},
 video:job=>{const r=state.recipes.find(x=>x.id===job.payload.recipeId);if(!r||scriptFingerprint(r)!==job.payload.scriptHash||job.kind==='render'&&(r.audioMedia?.id||null)!==(job.payload.audioId||null))throw Error('脚本或配音已变化，成片未覆盖，仍可在任务中心下载');r.returnedVideo={url:workflowBase()+job.result.videoUrl,jobId:job.id,recipeRev:r.rev,scriptHash:job.payload.scriptHash,reviewed:false,method:job.result.method};persist();render();toast('成片已回传并关联当前脚本，待人工审片');},
 knowledge:(data,code)=>{if(state.product.ourPick?.spu!==code)throw Error('当前产品已切换，知识库结果未写入');state.product.knowledge={product:data.product,sources:data.sources,loadedAt:new Date().toISOString()};state.product.facts=state.product.facts.filter(f=>f.source!=='美鹰知识库');const specs=data.product.specs||[];for(const spec of specs)if(spec.text)state.product.facts.push({id:'KB'+state.product.facts.length,text:`${spec.title||'规格'}：${spec.text}`,verified:false,source:'美鹰知识库'});state.product.rev++;state.recipes.forEach(r=>r.checks=[]);view.showProduct=true;persist();render();},
 shared:project=>{state.batch=project.state.batch||state.batch;state.sharedProject={id:project.id,name:project.name||project.state.batch,revision:project.revision};persist();},
 loadShared:loadStoredProject
});}
async function adaptBatch(){
 saveVisible();const assets=state.library.filter(a=>a.confirmed&&a.origin!=='demo');if(!assets.length){toast('请先校对来源素材，再进行我方产品改编');return;}
 try{await submitWorkflow('adapt',{product:clone(state.product),assets:assets.map(a=>({id:a.id,rev:a.rev,kind:a.kind,title:a.title,text:a.text,visual:a.visual,tag:a.tag}))},{auto:true});}catch(e){toast(e.message);}
}
function applyAdapted(data){
 if(data.productRev!==state.product.rev)throw Error('产品已更新，改编结果未覆盖，请按新资料重跑');
 const pending=data.assets||[];for(const item of pending){const a=state.library.find(x=>x.id===item.id);if(!a||a.rev!==data.assetRevs[item.id])throw Error('素材已被修改，改编结果未覆盖');}
 for(const item of pending){const a=state.library.find(x=>x.id===item.id);Object.assign(a,{adaptedText:item.adaptedText,adaptedVisual:item.adaptedVisual,factId:item.factId||'',adapted:false,adaptationMethod:data.method,rev:a.rev+1});}
 state.recipes.forEach(r=>r.checks=[]);persist();view.step=2;render();toast(`已生成${pending.length}条我方改编草稿，请在素材库核对并确认适配。`);
}
async function renderOwned(){
 saveVisible();const r=active();if(!r?.integrated){toast('请先整合脚本');return;}
 const issues=recipeIssues(r,state.library,state.product,allSources());if(issues.length){toast(issues[0]);return;}
 try{
  if(r.audioMedia?.scriptHash&&r.audioMedia.scriptHash!==scriptFingerprint(r))throw Error('配音对应旧脚本，请重新生成或上传配音');
  const shots=[];for(const shot of r.integrated.shots){const media=await uploadOwned(shot,state);shots.push({start:shot.start,end:shot.end,text:shot.text,title:shot.title,mediaId:media.id});}
  persist();await submitWorkflow('render',{recipeId:r.id,recipeRev:r.rev,scriptHash:scriptFingerprint(r),shots,audioId:r.audioMedia?.id||null},{auto:true});
 }catch(e){toast(e.message);}
}
async function generateVideo(){
 saveVisible();const r=active();if(!r?.integrated){toast('请先整合脚本');return;}
 const issues=recipeIssues(r,state.library,state.product,allSources());if(issues.length){toast(issues[0]);return;}
 try{await submitWorkflow('generate',{recipeId:r.id,recipeRev:r.rev,product:clone(r.productSnapshot),prompt:r.integrated.prompt,duration:totalDuration(r.parts),ratio:'9:16',costLimit:0});}catch(e){toast(e.message);}
}
document.addEventListener('change',async e=>{
 if(!['return-video-input','voiceover-file-input'].includes(e.target.id))return;
 const f=e.target.files[0],r=active();if(!f||!r)return;
 const recipeId=r.id,recipeRev=r.rev,scriptHash=scriptFingerprint(r),isVideo=e.target.id==='return-video-input';if(!f.type.startsWith(isVideo?'video/':'audio/')){toast(isVideo?'请选择视频文件':'请选择音频文件');return;}
 try{const media=await uploadWorkflow(f);if(!state.recipes.some(x=>x.id===recipeId&&x.rev===recipeRev&&scriptFingerprint(x)===scriptHash))throw Error('脚本版本已变化，文件已上传但未错误绑定，请重新回传');if(e.target.id==='return-video-input'){if(!f.type.startsWith('video/'))throw Error('请选择视频文件');r.returnedVideo={...media,recipeRev:r.rev,scriptHash,reviewed:false};}else {r.audioMedia=media;if(r.returnedVideo)r.returnedVideo.reviewed=false;}persist();render();toast('文件已上传并关联当前脚本版本');}catch(error){toast(error.message);}
});

function generationHandoff(){
 saveVisible();const r=active();if(!r?.integrated){toast('请先整合脚本');return;}
 const issues=recipeIssues(r,state.library,state.product,allSources());if(issues.length){toast(issues[0]);return;}
 const d=document.createElement('dialog');d.className='clipboard-copy-dialog';const title=document.createElement('h3');title.textContent='即梦免费生成 · 成片回传';d.append(title);
 const info=document.createElement('p');info.textContent='复制下方完整脚本，打开即梦，选择同款产品图、按当前剧本分段设置时长与9:16。仅在免费时生成。完成后回到本页点击“回传成片”，将视频关联到当前脚本。';d.append(info);
 const reference=cachedProductImage(r.productSnapshot.images?.[0]);if(reference){const img=document.createElement('img');img.src=reference;img.alt='当前产品主图参考';img.style.cssText='width:110px;height:110px;object-fit:contain;display:block;margin:10px 0';d.append(img);const imageLink=document.createElement('a');imageLink.href=reference;imageLink.download=(r.productSnapshot.asin||'product')+'-reference.webp';imageLink.textContent='下载当前产品参考主图';d.append(imageLink);}
 const text=document.createElement('textarea');text.readOnly=true;text.value=r.integrated.prompt;d.append(text);
 const actions=document.createElement('div');actions.className='actions';const copyButton=document.createElement('button');copyButton.textContent='复制生成提示词';copyButton.onclick=()=>copy(text.value);const link=document.createElement('a');link.textContent='打开即梦 ↗';link.href='https://jimeng.jianying.com/ai-tool/generate';link.target='_blank';link.rel='noreferrer';const close=document.createElement('button');close.textContent='返回工作台';close.onclick=()=>d.close();actions.append(copyButton,link,close);d.append(actions);d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
}

async function attachProductImage(){
 const a=state.library.find(x=>x.id===view.asset),image=state.product.images?.[0],url=cachedProductImage(image);if(!a||!url){toast('当前产品没有可读取的主图，请上传我方素材');return;}
 try{const response=await fetch(url);if(!response.ok)throw Error('产品主图读取失败');const blob=await response.blob(),key=uid();const file=new File([blob],`${state.product.asin||'product'}-main.webp`,{type:blob.type});await storeFile(key,file);a.media||=[];a.media.push({fileKey:key,kind:'image',filename:file.name,size:file.size,addedAt:new Date().toISOString(),productRev:state.product.rev});a.rev++;state.recipes.forEach(r=>r.checks=[]);persist();render();toast('已绑定当前产品主图，用于静态镜头；旧配方需同步素材版本。');}catch(e){toast(e.message);}
}

function scriptFingerprint(recipe){return JSON.stringify({rev:recipe.rev,productRev:recipe.productRev,integrated:recipe.integrated});}
document.addEventListener('change',e=>{
 if(e.target.id!=='returned-video-review')return;
 const r=active();if(!r?.returnedVideo)return;
 if(scriptFingerprint(r)!==r.returnedVideo.scriptHash||r.checks.length!==REVIEW_ITEMS.length||recipeIssues(r,state.library,state.product,allSources()).length){e.target.checked=false;toast('请先核对当前脚本与成片是否对应，并完成脚本检查');return;}
 r.returnedVideo.reviewed=e.target.checked;r.returnedVideo.reviewedAt=e.target.checked?new Date().toISOString():null;persist();toast(e.target.checked?'已记录成片人工审核':'已撤销成片审核');
});

function matchingRecipe(job){const r=state.recipes.find(x=>x.id===job.payload.recipeId);if(!r||scriptFingerprint(r)!==job.payload.scriptHash)throw Error('脚本版本已变化，结果保留在任务中心，未覆盖当前内容');return r;}
async function translateBatch(){saveVisible();const r=active();if(!r?.integrated){toast('请先整合脚本');return;}try{await submitWorkflow('translate',{recipeId:r.id,scriptHash:scriptFingerprint(r),shots:r.integrated.shots.map(s=>({title:s.title,text:s.text}))},{auto:true});}catch(e){toast(e.message);}}
async function localVoiceover(){
 saveVisible();const r=active();if(!r?.integrated){toast('请先整合脚本');return;}
 try{
 const data=await workflowRequest('/api/voices');if(!data.voices.length)throw Error('系统没有可用语音，请上传音频');
 const d=document.createElement('dialog');d.className='clipboard-copy-dialog';const heading=document.createElement('h3');heading.textContent='免费本地配音';d.append(heading);
 const info=document.createElement('p');info.textContent='使用服务电脑已安装语音，生成音频文件。选择对应语言，试听并核对当前剧本时长。';d.append(info);
 const select=document.createElement('select');select.setAttribute('aria-label','系统语音');for(const v of data.voices){const o=document.createElement('option');o.value=v.name;o.textContent=v.name;select.append(o);}d.append(select);
 const rate=document.createElement('input');rate.type='number';rate.min=-4;rate.max=4;rate.value=0;rate.setAttribute('aria-label','语速（-4至4）');d.append(rate);
 const text=document.createElement('textarea');text.setAttribute('aria-label','配音文案');text.value=r.integrated.voiceover;d.append(text);
 const button=document.createElement('button');button.textContent='免费生成配音';button.onclick=async()=>{button.disabled=true;try{if(active()?.id!==r.id)throw Error('当前脚本已切换');await submitWorkflow('voiceover',{recipeId:r.id,scriptHash:scriptFingerprint(r),text:text.value,voice:select.value,rate:Number(rate.value),duration:totalDuration(r.parts)},{auto:true});d.close();}catch(e){toast(e.message);button.disabled=false;}};
 const close=document.createElement('button');close.textContent='关闭';close.onclick=()=>d.close();d.append(button,close);d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
 }catch(e){toast(e.message);}
}
document.addEventListener('input',e=>{if(e.target.matches('[data-handoff-raw]')){state.handoffDrafts||={};state.handoffDrafts[e.target.dataset.handoffRaw]=e.target.value;if(state.handoffImportErrors)delete state.handoffImportErrors[e.target.dataset.handoffRaw];document.querySelectorAll('[data-import-feedback]').forEach(x=>{if(x.dataset.importFeedback===e.target.dataset.handoffRaw)x.remove();});persist();return;}const el=e.target;if(!el.matches('[data-translation]'))return;const r=active();if(!r?.integrated)return;r.integrated.translations||={};const lang=el.dataset.lang,index=Number(el.dataset.index);r.integrated.translations[lang]||=[];r.integrated.translations[lang][index]||={};r.integrated.translations[lang][index][el.dataset.translation]=el.value;r.integrated.translationMethod='edited_translation_pending_review';r.checks=[];persist();});


installBatch({state:()=>state,toast,more:()=>{saveVisible();view.step=0;view.handoff=false;view.sampleOpen=false;persist();render();
 const focus=state.product?.ourPick?document.querySelector('#candidates-panel'):document.querySelector('#our-query');
 focus?.scrollIntoView({block:'start'});focus?.focus({preventScroll:true});},load:project=>{saveVisible();loadStoredProject(project);}});
function loadStoredProject(project){if(!project.state?.sources||!project.state?.library)throw Error('共享项目格式无效');state=project.state;migrateAdaptationPolicy(state);syncCategoryState(state);state.sharedProject={id:project.id,name:project.name||project.state.batch,revision:project.revision};view.creativeCanvas=!!state.workspaceCanvasMode;view.step=Number.isInteger(state.workspaceStep)&&state.workspaceStep>=0&&state.workspaceStep<=5?state.workspaceStep:projectNext(state).step;view.handoff=false;view.video=state.sources.find(s=>s.id===state.workspaceVideo&&s.enabled!==false)?.id||state.sources.find(s=>s.enabled!==false)?.id;persist();render();toast('已恢复方案与上次制作进度');}

async function openScriptLink(){
 const id=new URLSearchParams(location.search).get('script');
 if(!id||!/^[a-f0-9]{32}$/.test(id))return;
 const {job}=await workflowRequest('/api/jobs/'+id);
 if(job.kind!=='product_rewrite'||job.status!=='done')throw Error('这版脚本尚未完成，可在任务与项目中查看');
 const canvas=state.canvasCreation,record=canvas?.rewriteJob;
 if(record&&!canvas.sequenceEdited){
  const context=scriptContext(state);
  if(job.payload.context.productKey===context.productKey&&job.payload.context.requestId===context.requestId&&
   (job.id===record.id||matchingRetry([job],record,context))){
   view.step=4;view.creativeCanvas=false;state.legacyAssessment=false;persist();render();return;
  }
 }
 showReceipt(job);
}
