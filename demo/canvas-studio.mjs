import {addCanvasReference} from './canvas-library.mjs?v=20261209-studio-1';
let fullscreen=false,nativeRequested=false;
export const isCanvasFullscreen=()=>fullscreen;
export function closeCanvasFullscreen(){
 fullscreen=false;document.body.classList.remove('canvas-fullscreen-open');
 if(nativeRequested&&document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});nativeRequested=false;
}
export function renderCanvasStudioHeader(){return `<div class="canvas-studio-heading"><span>画布创作 · 从素材库补充缺失的钩子、卖点和收尾</span><button type="button" data-canvas-fullscreen aria-pressed="${fullscreen}">${fullscreen?'退出全屏':'全屏创作'}</button></div>`;}
export function installCanvasStudio(h){
 document.addEventListener('click',async e=>{
  if(!e.target.closest('[data-canvas-fullscreen]'))return;e.preventDefault();
  if(fullscreen){closeCanvasFullscreen();h.render();return;}
  fullscreen=true;document.body.classList.add('canvas-fullscreen-open');
  let request;try{request=document.documentElement.requestFullscreen?.();}catch{}
  h.render();
  try{if(request){await request;nativeRequested=!!document.fullscreenElement;}}catch{h.toast('已进入全窗口画布；按Esc退出');}
 });
 document.addEventListener('fullscreenchange',()=>{if(nativeRequested&&!document.fullscreenElement){closeCanvasFullscreen();h.render();}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fullscreen){closeCanvasFullscreen();h.render();}});
 document.addEventListener('change',e=>{
  const el=e.target,s=h.getState();
  if(el.matches('[data-canvas-category]')){s.canvasLibraryCategories||={};s.canvasLibraryCategories[el.dataset.canvasCategory]=el.value;h.persist();h.render();return;}
  if(!el.matches('[data-canvas-library]')||!el.value)return;
  const kind=el.dataset.canvasLibrary,category=document.querySelector(`[data-canvas-category="${kind}"]`)?.value;
  try{const a=addCanvasReference(s,kind,category,el.value);h.persist();h.render();h.toast('已从素材库加入画布，来源与原始解析保留');
   const card=[...document.querySelectorAll('[data-cb-id]')].find(x=>x.dataset.cbId===a.id);card?.scrollIntoView({block:'nearest',inline:'nearest'});
  }catch(err){h.toast(err.message);}
 });
}
