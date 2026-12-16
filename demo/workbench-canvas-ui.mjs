import {webScript} from './canvas-stage.mjs';
import {canvasBinding,canvasStateForWorkbench,applyCanvasToWorkbench,prepareCanvasRecipe} from './canvas-workbench-sync.mjs?v=20261210-canvas-sync-1';
export function installWorkbenchCanvas(h){let activeBinding='';
 const frame=()=>document.querySelector('#workbench-creative-canvas');
 function status(text){const node=document.querySelector('.wb-canvas-sync-status');if(node)node.textContent=text;}
 function sendInit(){const el=frame();if(!el)return;const state=h.getState();activeBinding=canvasBinding(state);el.contentWindow?.postMessage({type:'meiying:canvas-init',binding:activeBinding,state:canvasStateForWorkbench(state)},location.origin);status('已带入当前商品与素材；画布草稿本机自动保存，同步后纳入当前方案');}
 function mount(){const el=frame();if(!el||el.dataset.syncMounted)return;el.dataset.syncMounted='true';el.addEventListener('load',sendInit);}
 window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==frame()?.contentWindow)return;const data=event.data||{};if(data.type==='meiying:canvas-ready'){sendInit();return;}
 if(data.type==='meiying:open-production'&&frame().dataset.generation){h.production();return;}
 if(data.type==='meiying:edit-sequence'){h.edit();return;}
 if(data.type==='meiying:storyboard-focus'){
  if(frame().dataset.generation)return;
  frame().parentElement.classList.toggle('wb-focus',!!data.open);return;
 }if(data.type==='meiying:canvas-dirty'){status(data.saved?'画布有新编辑 · 草稿已在本机保存，点击同步以更新当前方案':'画布有新编辑 · 正在保存本机草稿，可点击同步以更新当前方案');return;}if(data.type!=='meiying:canvas-sync')return;try{const current=h.getState(),stored=JSON.parse(localStorage.getItem('meiying-three-video-v2')||'null');if(stored&&canvasBinding(stored)!==canvasBinding(current))throw Error('另一工作台窗口已修改资料，请保留画布草稿并刷新工作台后再同步');let next=applyCanvasToWorkbench(stored||current,data.state,data.binding);if(data.adopt)next=prepareCanvasRecipe(next);const job=next.canvasCreation?.rewriteJob;
 const submitted=(!!job?.generationBoard&&job.id!==current.canvasCreation?.rewriteJob?.id)||
  (!!data.openBoard&&webScript(next.canvasCreation)&&!frame().dataset.generation);
 activeBinding=canvasBinding(next);
 h.apply(next,!!data.adopt,submitted,!!data.flowBoard);
 if(submitted||data.flowBoard)return;
 if(frame()?.dataset.generation){
  const currentStep=document.querySelector('.workflow [data-id="4"] small');
  if(currentStep)currentStep.textContent=next.canvasCreation?.approvedHash?'画布稿已确认':(webScript(next.canvasCreation)||job?.applied)?'待审阅':(['queued','running'].includes(job?.status)?'正在生成':job&&!job.applied?'脚本未完成':'编排已保存');
  const previous=document.querySelector('.workflow [data-id="3"] small');
  if(previous)previous.textContent=(next.canvasCreation?.segmentMatches?.length||0)+' 个镜头已编排';
 }event.source.postMessage({type:'meiying:canvas-ack',binding:activeBinding},location.origin);status('已同步到当前工作台方案 · '+(next.canvasCreation?.shots?.length||0)+'个镜头');if(data.adopt)h.toast('画布镜头已带入第5步，下一步按我方依据适配与审阅');if(data.back)h.mode(false);}catch(err){event.source.postMessage({type:'meiying:canvas-error',message:err.message},location.origin);status('未覆盖工作台：'+err.message);h.toast(err.message);}});
 document.addEventListener('click',event=>{const button=event.target.closest('[data-wb-canvas]');if(!button)return;const action=button.dataset.wbCanvas;if(action==='open'){if(!h.getState().product?.asin&&!h.getState().product?.sku){h.toast('先选择我方商品，再打开创作画布');return;}h.mode(true);}if(action==='board'){frame()?.contentWindow?.postMessage({type:'meiying:shot-board'},location.origin);return;}
 if(action==='match'||action==='write'){frame()?.contentWindow?.postMessage({type:'meiying:storyboard',mode:action},location.origin);return;}
 if(action==='plan'||action==='read'){
  frame()?.contentWindow?.postMessage({type:'meiying:storyboard',mode:action==='plan'?'plan':'auto'},location.origin);return;
 }if(action==='legacy'){frame()?.contentWindow?.postMessage({type:'meiying:canvas-import-standalone'},location.origin);return;}if(action==='sync'||action==='adopt'||action==='back'){frame()?.contentWindow?.postMessage({type:'meiying:canvas-publish',adopt:action==='adopt',back:action==='back'},location.origin);}if(action==='fullscreen'){frame()?.parentElement?.requestFullscreen?.().catch(()=>h.toast('浏览器未允许全屏，可使用页面内画布'));}});
 return {mount};
}
