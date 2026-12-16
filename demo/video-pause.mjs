// Shared controls for dynamically inserted videos, including dialogs and embedded canvas pages.
const installed=new WeakMap();
const style=document.createElement('style');style.textContent=`
.video-playback-actions{display:flex;gap:6px;align-items:center;margin:6px 0;position:relative;z-index:9}
.video-playback-actions button{font:12px/1.5 "Microsoft YaHei",sans-serif;border:1px solid #d4ddeb;border-radius:6px;background:#fff;color:#475b78;padding:5px 11px;cursor:pointer;min-height:30px}
.video-playback-actions button:focus-visible{outline:2px solid #899fc8;outline-offset:2px}
.video-playback-actions button:disabled{opacity:.55;cursor:default}
.video-playback-actions small{font-size:10px;color:#78869a}
.cand-video>.video-playback-actions{position:absolute;top:5px;right:4px;margin:0;left:auto;z-index:10}
.cand-video>.video-playback-actions button{font-size:10px;padding:3px 6px;min-height:25px;background:#fffffff2}
.cand-video>.video-playback-actions small{display:none}
.cand-video>.video-playback-actions button:nth-child(2){display:none}
.cand-video>.video-playback-actions.is-paused button:first-child{display:none}
.cand-video>.video-playback-actions.is-paused button:nth-child(2){display:block}
`;document.head.append(style);
function attach(video){let old=installed.get(video);if(old){if(video.nextElementSibling!==old.bar)video.after(old.bar);return;}video.controls=true;
 const bar=document.createElement('div');bar.className='video-playback-actions';const pause=document.createElement('button'),play=document.createElement('button'),status=document.createElement('small');pause.type=play.type='button';pause.textContent='暂停';play.textContent='播放';pause.setAttribute('aria-label','暂停此视频');play.setAttribute('aria-label','播放此视频');bar.append(pause,play,status);
 const update=()=>{bar.classList.toggle('is-paused',video.paused);pause.disabled=video.paused;play.textContent=video.ended?'重新播放':video.paused&&video.currentTime>0?'继续播放':'播放';status.textContent=video.error?'视频加载失败':video.ended?'已结束':video.paused?'已暂停':'播放中';};
 const click=(event,action)=>{event.preventDefault();event.stopPropagation();if(action==='pause'){video.pause();update();}else{if(video.ended)video.currentTime=0;video.play().then(update).catch(()=>{status.textContent='无法播放，请检查视频链接';});}};
 pause.addEventListener('click',event=>click(event,'pause'));play.addEventListener('click',event=>click(event,'play'));
 for(const type of ['play','pause','ended','loadedmetadata','emptied','error'])video.addEventListener(type,update);
 installed.set(video,{bar});video.after(bar);update();
}
let pending=false;function scan(){pending=false;for(const video of document.querySelectorAll('video'))attach(video);for(const bar of document.querySelectorAll('.video-playback-actions'))if(bar.previousElementSibling?.tagName!=='VIDEO')bar.remove();}
const observer=new MutationObserver(()=>{if(pending)return;pending=true;queueMicrotask(scan);});observer.observe(document.body,{childList:true,subtree:true});scan();
