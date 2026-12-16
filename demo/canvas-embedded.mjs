import {importStandaloneCanvas} from './canvas-workbench-sync.mjs?v=20261210-canvas-sync-1';
const STORE='meiying-workbench-canvas-drafts';
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open(STORE,1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function read(key){const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('drafts').objectStore('drafts').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{d.close();}}
async function write(key,state){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('drafts','readwrite');t.objectStore('drafts').put({key,state:structuredClone(state),savedAt:new Date().toISOString()});t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}finally{d.close();}}
export function installEmbeddedCanvas(h){let binding='',bound=false,timer;const key=()=>binding;function draft(state){if(!bound)return;clearTimeout(timer);const owner=key();timer=setTimeout(()=>write(owner,state).then(()=>parent.postMessage({type:'meiying:canvas-dirty',saved:true},location.origin)).catch(()=>h.toast('画布本机草稿保存失败，请立即同步到工作台')),150);parent.postMessage({type:'meiying:canvas-dirty',saved:false},location.origin);}
 function publish(options={}){if(!bound){h.toast('正在读取当前工作台商品，请稍后');return;}const s=h.snapshot();parent.postMessage({type:'meiying:canvas-sync',binding,state:s,adopt:!!options.adopt,back:!!options.back,openBoard:!!options.openBoard,flowBoard:!!options.flowBoard},location.origin);}
 window.addEventListener('message',async event=>{if(event.origin!==location.origin||event.source!==parent)return;const data=event.data||{};if(data.type==='meiying:shot-board'){document.dispatchEvent(new CustomEvent('open-shot-board'));return;}if(data.type==='meiying:storyboard'){
   if(!bound){h.toast('正在读取方案，请稍后打开');return;}
   if(data.mode==='match'||data.mode==='write'){
    if(!document.querySelector('#storyboard[open]'))document.querySelector('.flow-toolbar [data-storyboard="plan"]')?.click();
    document.querySelector(data.mode==='match'?'#storyboard [data-sb=match-picker]':'#storyboard [data-sb=exchange]')?.click();
    return;
   }
   document.querySelector(data.mode==='plan'?'.flow-toolbar [data-storyboard="plan"]':'#sb-current')?.click();return;
  }
  if(data.type==='meiying:canvas-init'){if(binding===data.binding)return;binding=data.binding;const incoming=binding;bound=false;
 let state=data.state;try{const saved=await read(incoming);if(saved?.state)state=saved.state;}catch{}
 if(binding!==incoming)return;
 bound=true;h.bind(state);document.body.classList.add('workbench-embedded');const label=document.querySelector('.demo-label');if(label)label.textContent='已绑定当前工作台方案';return;}if(data.type==='meiying:canvas-import-standalone'){try{const legacy=JSON.parse(localStorage.getItem('meiying-canvas-creation-v1')||'null'),merged=importStandaloneCanvas(h.snapshot(),legacy);h.bind(merged);draft(merged);h.toast('原画布草稿已导入；请检查后同步，原独立画布保持保留');}catch(err){h.toast(err.message);}return;}if(data.type==='meiying:canvas-publish'){publish(data);return;}if(data.type==='meiying:canvas-ack'){binding=data.binding;write(key(),h.snapshot()).catch(()=>{});if(new URLSearchParams(location.search).get('stage')!=='5')h.toast('已同步到当前工作台方案');return;}if(data.type==='meiying:canvas-error')h.toast(data.message);});
 document.querySelector('.top .brand')?.addEventListener('click',e=>{e.preventDefault();publish({back:true});});
 const save=document.querySelector('#save-creation');if(save){save.textContent='同步到工作台';save.onclick=()=>publish();}const note=document.querySelector('.asset-note');if(note)note.innerHTML='<b>当前工作台的创作画布</b><p>商品、反解素材和卖点规划已从工作台带入。草稿在本机自动保存，点击“同步到工作台”纳入当前方案。</p><p>原独立画布草稿保留；同步不代表脚本或视频已审核。</p>';
 parent.postMessage({type:'meiying:canvas-ready'},location.origin);return {draft,publish};}
