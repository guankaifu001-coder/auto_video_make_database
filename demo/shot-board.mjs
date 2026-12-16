import {scriptStatus,roles,languages,speech,seconds,clipRows,reviewIssues} from './storyboard.mjs';
import {creationContext} from './generation-package.mjs?v=20261211-segment-script-1';
import {shotLinks} from './production-files.mjs';
import {generationHost} from './shot-generation-ui.mjs?v=20261216-folder-1';
import {safeLink} from './dreamina-integration.mjs?v=20261216-folder-1';
import {approvalFingerprint} from './generation-package.mjs?v=20261211-segment-script-1';

const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function installShotBoard(h){
 const board=document.createElement('dialog');
 board.id='shot-board';board.setAttribute('aria-label','分镜制作画布');
 document.body.append(board);
 const focus=open=>{if(parent!==window)parent.postMessage({type:'meiying:storyboard-focus',open},location.origin);};
 let packing=false;
 board.addEventListener('cancel',ev=>{if(packing)ev.preventDefault();});
 board.addEventListener('close',()=>{
  board.querySelectorAll('video').forEach(v=>v.pause());
  if(!document.querySelector('#storyboard[open]')&&!board.open)focus(false);
 });
 const status=text=>board.querySelector('[role=status]').textContent=text;
 const embedded=parent!==window&&new URLSearchParams(location.search).get('stage')==='5';
 let syncing=false;
 function syncStatus(){
  const s=h.getState(),job=s.canvasCreation.dreaminaJob,el=board.querySelector('[data-ob=sync]');
  if(!el||!job||job.fingerprint!==approvalFingerprint(s)||job.requestId!==creationContext(s).requestId)return;
  const url=safeLink(job.result?.webUrl);
  if(job.status==='done'&&url&&job.result.linked){
   const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';
   link.textContent='打开即梦画布 ↗';el.replaceWith(link);status('即梦已同步 · '+job.result.nodeCount+' 个可编辑节点 · '+job.result.edgeCount+' 条连线');return;
  }
  if(job.status==='done'&&url){el.disabled=false;el.textContent='补齐卖点与连线';status('已同步商品图和脚本，可在原画布补齐关联。');return;}
  const active=['queued','running'].includes(job.status);
  el.disabled=active;el.textContent=active?'正在同步…':'重新同步到即梦';
  status(job.error||job.progress||'同步任务已提交。');
 }
 async function video(service='grok'){
  if(!scriptStatus(h.getState()).approved){h.edit('script');return;}
  if(!board.open)show();
  if(!board.open||board.querySelector('.ob-video'))return;
  const pane=document.createElement('section');
  pane.className='ob-video';
  pane.innerHTML='<div class="ob-video-head"><button data-ob="return">← 返回分镜</button><strong>按片段生成视频</strong><span>核对费用后确认生成</span>'+
   (embedded?'<button data-ob="production">第 6 步 · 片段与成片 →</button>':'')+'</div><div class="ob-video-main"><p role="status">正在读取本稿的镜头与配图…</p></div>';
  board.append(pane);board.classList.add('ob-making');
  board.querySelectorAll('video').forEach(v=>v.pause());
  pane.querySelector('button').focus();
  const body=pane.querySelector('.ob-video-main');
  try{
   await h.prepare();
   if(!pane.isConnected)return;
   body.innerHTML=generationHost('canvas');
   h.connect();await h.transfer(service);
  }catch(err){body.textContent=err.message;}
 }
 function show(){
  if(board.open)return;
  const s=h.getState(),c=s.canvasCreation,rows=c.shots,flag=scriptStatus(s);
  if(!rows.length||flag.stale){h.edit(flag.pending?'candidate':'plan');return;}
  const links=shotLinks(s),product=creationContext(s).product;
  const image=id=>product.images.find(x=>x.id===id);
  const issues=reviewIssues(s);
  board.innerHTML=`<div class="ob-head"><div><strong>分镜制作画布</strong>　${e(product.asin)} · ${e(product.market)}　<span>${flag.approved?'已审阅':'待审阅'}</span></div>
   <div><button data-ob="plan">调整编排</button> <button data-ob="exit">${embedded?'返回第 5 步':'返回自由画布'}</button></div></div>
   <div class="ob-top"><div><h2>${e(product.name)}</h2>
   <p>${rows.length} 镜 · ${seconds(rows)} 秒 · ${e(languages[c.language]||c.language)} · 竖屏 9:16 · 分 ${clipRows(rows).length} 段制作</p></div>
   <div><b>全片风格</b><p>${e(c.styleBrief||'按我方商品原图')}</p></div></div>
   <div class="ob-body">
    ${(c.rewriteJob?.reviewNotes||[]).map(n=>'<p class="ob-note">'+e(n)+'</p>').join('')}
    <div class="ob-track">${links.map(({start,end,refs},i)=>{
     const r=rows[i];
     return `<article data-role="${e(r.kind)}">
     <div class="ob-time"><b>${String(i+1).padStart(2,'0')}　${roles[r.kind]}</b><span>${start} – ${end} s</span></div>
     <div class="ob-card">
      <h3>${e(r.title)}</h3>
      <div class="ob-media">
       <div><small>我方商品图</small><div class="ob-photos">${r.imageIds.filter(image).map(id=>`<img src="${e(h.imageUrl(image(id).url))}" alt="${e(id)}" title="${e(id)}">`).join('')}</div></div>
       <div><small>参考原片</small>${refs.map(a=>a.url?`<video controls playsinline preload="none" src="${e(a.url)}#t=${a.start},${a.end}" data-start="${a.start}" data-end="${a.end}"></video><a href="${e(a.url)}#t=${a.start},${a.end}" target="_blank" rel="noreferrer">${e(a.id)} · ${a.start}–${a.end}s ↗</a>`:'缺少原片链接').join('')||'原创镜头'}</div>
      </div>
      <p class="ob-speech">${e(r.text||'无口播')}</p>
      <small>情绪</small><p>${e(r.emotion||'未标注')}</p>
      ${r.factIds.map(id=>`<details><summary>我方卖点 · ${e(id)}</summary>${e(product.facts.find(f=>f.id===id)?.text)}</details>`).join('')}
      <details open><summary>画面与提示词</summary>${e(r.visual)}</details>
      ${(r.blockers||[]).map(x=>'<p class="ob-issue">'+e(x)+'</p>').join('')}
      <button data-ob="script" data-idx="${i}">编辑第 ${i+1} 镜</button>
     </div></article>`;
    }).join('')}</div>
    <section><b>连续口播</b><p>${e(speech(rows)||'无口播')}</p></section>
   </div>
   <div class="ob-foot"><div role="status">${issues.length?'还有 '+issues.length+' 项待处理，可先下载草稿。':'脚本、逐镜指令、商品图和字幕将一起打包。'}</div>
    <details class="ob-alt"><summary>其他导出</summary><div>
      <label><input type="checkbox" data-with-video> 附可读取的参考原片</label>
      <button data-ob="zip">下载通用制作包</button>${flag.approved?'<button data-ob="sync">同步到即梦画布</button><button data-ob="jimeng">转即梦</button>':''}
    </div></details>
    <button data-ob="next" class="ob-main">${flag.approved?'Grok 视频方案':'审阅脚本'}</button></div>`;
  board.classList.remove('ob-making');syncStatus();
  board.querySelectorAll('video').forEach(v=>{
   const from=Number(v.dataset.start),to=Number(v.dataset.end);
   v.onplay=()=>{
    board.querySelectorAll('video').forEach(o=>{if(o!==v)o.pause();});
    if(v.currentTime<from||v.currentTime>=to)v.currentTime=from;
   };
   v.ontimeupdate=()=>{if(to>from&&v.currentTime>=to&&!v.paused)v.pause();};
   v.onerror=()=>{v.parentElement.querySelector('a').textContent='请打开原片查看 ↗';};
  });
  board.showModal();focus(true);if(flag.approved)h.restoreSync?.();
 }
 board.addEventListener('click',async ev=>{
  const btn=ev.target.closest('[data-ob]');if(!btn||packing)return;
  const a=btn.dataset.ob;
  if(a==='return'){board.querySelectorAll('.ob-video video').forEach(v=>v.pause());board.classList.remove('ob-making');board.querySelector('.ob-video')?.remove();board.querySelector('[data-ob=next]')?.focus();return;}
  if(a==='production'&&embedded){parent.postMessage({type:'meiying:open-production'},location.origin);return;}
  if(a==='next'&&scriptStatus(h.getState()).approved){await h.web();return;}
  if(a==='jimeng'){await video('jimeng');return;}
  if(a==='sync'){
   if(syncing||!scriptStatus(h.getState()).approved)return;
   if(!confirm('同步当前商品图、勾选的卖点和已审分镜，并关联到即梦 Seedance 2.5 视频草稿？按列排列节点，不上传参考原片，不生成视频。'))return;
   syncing=true;btn.disabled=true;status('正在准备脚本和商品图…');
   try{await h.sync();syncStatus();}
   catch(err){status(err.message);btn.disabled=false;}
   finally{syncing=false;}
   return;
  }
  if(a==='zip'){
   packing=true;btn.disabled=true;
   try{await h.exportPack(board.querySelector('[data-with-video]').checked,status);}
   finally{packing=false;btn.disabled=false;}
   return;
  }
  board.close();
  if(parent!==window&&new URLSearchParams(location.search).get('stage')==='5'&&a==='plan'){
   parent.postMessage({type:'meiying:edit-sequence'},location.origin);return;
  }
  if(a==='exit')return;
  h.edit(a==='plan'?'plan':'script',Number(btn.dataset.idx||0));
 });
 document.addEventListener('open-shot-board',show);
 return {show,video,syncStatus};
}
