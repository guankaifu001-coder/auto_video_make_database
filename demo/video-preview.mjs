const safe=x=>{try{const u=new URL(x);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}};
export function openVideoPreview({url,poster,title}){
 const src=safe(url);if(!src)return;
 document.querySelector('#catalog-video-dialog')?.close();document.querySelector('#catalog-video-dialog')?.remove();
 const dialog=document.createElement('dialog');dialog.id='catalog-video-dialog';dialog.className='catalog-video-dialog';
 dialog.innerHTML='<div class="video-dialog-head"><div><h3></h3><p>参考原视频 · 可暂停、拖动进度或全屏查看</p></div><button type="button" aria-label="关闭视频">关闭</button></div><div class="video-dialog-player"><video controls playsinline preload="metadata"></video><p class="video-dialog-error" hidden>视频暂时无法加载，可能是原链接访问受限或失效。可打开原链接核对，未生成替代画面。</p></div><div class="video-dialog-foot"><a target="_blank" rel="noreferrer">打开原视频链接 ↗</a><span>视频数据来自MCP，播放依赖原文件服务。</span></div>';
 dialog.querySelector('h3').textContent=title||'参考视频';const player=dialog.querySelector('video');player.src=src;const cover=safe(poster);if(cover)player.poster=cover;const link=dialog.querySelector('a');link.href=src;
 const error=dialog.querySelector('.video-dialog-error');player.addEventListener('error',()=>error.hidden=false);player.addEventListener('loadeddata',()=>error.hidden=true);
 dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{player.pause();player.removeAttribute('src');player.load();dialog.remove();});dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 document.body.append(dialog);dialog.showModal();player.play().catch(e=>{if(e.name!=='NotAllowedError')error.hidden=false;});
}
