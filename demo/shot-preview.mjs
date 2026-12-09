// 成片预览：按整合脚本的顺序拼接来源视频片段，加字幕和时间轴。
// 只播放已上传/已选来源的原片，不生成新画面、不调用任何模型。
const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmt=t=>{t=Math.max(0,t);const m=Math.floor(t/60),s=t%60;return `${m}:${(s<10?'0':'')+s.toFixed(1)}`;};
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));

export async function mountShotPreview(root,{shots,resolveSource,productName=''}){
  if(!root)return null;
  const items=shots.map(s=>({
    ...s,
    duration:Math.max(0,Number(s.end)-Number(s.start)),
    el:null,video:null,src:null,
    seekStart:Number.isFinite(Number(s.sourceStart))?Number(s.sourceStart):0,
    seekEnd:Number.isFinite(Number(s.sourceEnd))?Number(s.sourceEnd):Number(s.end)
  }));
  const total=items.reduce((a,s)=>a+s.duration,0)||1;
  root.innerHTML=`<div class="shot-preview">
    <div class="sp-stage"><div class="sp-media"></div><div class="sp-sub"></div><button class="sp-big-play" type="button" aria-label="播放">▶</button></div>
    <div class="sp-meta"><b class="sp-title"></b><span class="sp-time"></span></div>
    <div class="sp-bar" role="progressbar" aria-label="预览进度"><i></i></div>
    <div class="sp-controls">
      <button type="button" data-sp="prev" class="text">上一个</button>
      <button type="button" data-sp="toggle" class="primary">▶ 播放预览</button>
      <button type="button" data-sp="next" class="text">下一个</button>
      <button type="button" data-sp="restart" class="text">从头</button>
      <button type="button" data-sp="sound" class="text">声音：关</button>
      <span class="sp-note"></span>
    </div>
    <div class="sp-list"></div>
    <p class="sub">预览按来源原片片段顺序拼接，只加字幕；画面比例与来源视频一致，不是最终生成效果。</p>
  </div>`;
  const stage=root.querySelector('.sp-media'),sub=root.querySelector('.sp-sub'),bigPlay=root.querySelector('.sp-big-play');
  const titleEl=root.querySelector('.sp-title'),timeEl=root.querySelector('.sp-time'),fill=root.querySelector('.sp-bar i');
  const controls=root.querySelector('.sp-controls'),note=root.querySelector('.sp-note'),listEl=root.querySelector('.sp-list');
  const toggleBtn=controls.querySelector('[data-sp="toggle"]'),soundBtn=controls.querySelector('[data-sp="sound"]');
  let idx=0,playing=false,raf=0,base=0,offset=0,destroyed=false,muted=true,ended=false;

  note.textContent='正在准备来源片段…';
  for(const it of items){
    it.el=document.createElement('div');
    it.el.className='sp-layer';
    stage.appendChild(it.el);
    try{
      const src=await resolveSource(it);
      if(src){
        if(typeof src==='object'&&src.kind==='image'){const img=document.createElement('img');img.src=src.url;img.style.cssText='width:100%;height:100%;object-fit:contain';it.el.appendChild(img);it.image=img;continue;}
        const v=document.createElement('video');
        v.src=typeof src==='object'?src.url:src;v.muted=true;v.playsInline=true;v.preload='metadata';
        it.el.appendChild(v);it.video=v;it.src=src;
      }
    }catch(error){console.warn('preview source failed',it.assetId,error);}
    if(!it.video){
      it.el.innerHTML=`<div class="sp-card"><small>无来源原片</small><b>${esc(it.title||'字幕卡')}</b><span>${esc(it.visual||productName||'')}</span></div>`;
      it.video=null;
    }
    if(destroyed)return null;
  }
  note.textContent=`共 ${items.length} 镜 · 总时长 ${fmt(total)}`;

  items.forEach((it,i)=>{
    const chip=document.createElement('button');
    chip.type='button';chip.className='sp-chip';
    chip.innerHTML=`<b>${i+1}</b><span>${fmt(it.start)}–${fmt(it.end)}</span>${esc(it.title||'')}`;
    chip.addEventListener('click',()=>{ended=false;startShot(i);});
    listEl.appendChild(chip);
  });
  const chips=[...listEl.children];

  function pauseClock(){cancelAnimationFrame(raf);raf=0;if(items[idx]?.video)items[idx].video.pause();}
  function pause(){if(!playing)return;playing=false;pauseClock();syncButtons();}
  function syncButtons(){toggleBtn.textContent=playing?'⏸ 暂停':'▶ 播放预览';toggleBtn.classList.toggle('primary',!playing);bigPlay.hidden=playing||ended;soundBtn.textContent=`声音：${muted?'关':'开'}`;}
  function syncSub(){sub.textContent=items[idx]?.text||'';sub.hidden=!sub.textContent;}
  function elapsedInShot(){return playing?Math.min(items[idx].duration,(performance.now()-base)/1000):offset;}
  function elapsedTotal(){let e=0;for(let i=0;i<idx;i++)e+=items[i].duration;return e+elapsedInShot();}
  function tick(){
    if(destroyed||!playing)return;
    const it=items[idx];
    if(elapsedInShot()>=it.duration-0.02){next();return;}
    update();
    raf=requestAnimationFrame(tick);
  }
  function update(){
    const e=elapsedInShot();
    fill.style.width=`${clamp(elapsedTotal()/total*100,0,100)}%`;
    timeEl.textContent=`${fmt(elapsedTotal())} / ${fmt(total)}`;
    titleEl.textContent=`${idx+1}/${items.length} · ${items[idx]?.title||''}`;
    chips.forEach((c,i)=>c.classList.toggle('active',i===idx));
    syncSub();
  }
  function startShot(i,startAt=0){
    if(destroyed||!items.length)return;
    pauseClock();
    idx=clamp(i,0,items.length-1);
    const it=items[idx];
    items.forEach((x,j)=>x.el.classList.toggle('active',j===idx));
    const begin=clamp(startAt,0,Math.max(0,it.duration-0.01));
    if(it.video){
      try{
        const dur=Number(it.video.duration)||it.seekEnd;
        const from=clamp(it.seekStart+begin,0,Math.max(0,dur-0.04));
        it.video.currentTime=from;
        it.video.muted=muted;
        it.video.play().catch(()=>{});
      }catch(error){console.warn('preview seek failed',error);}
    }
    offset=begin;base=performance.now()-begin*1000;playing=true;ended=false;
    syncButtons();update();
    cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
  }
  function next(){
    if(idx>=items.length-1){finish();return;}
    startShot(idx+1);
  }
  function finish(){
    playing=false;ended=true;pauseClock();
    fill.style.width='100%';timeEl.textContent=`${fmt(total)} / ${fmt(total)}`;
    titleEl.textContent=`预览结束 · 共 ${items.length} 镜`;
    syncButtons();
  }
  function toggle(){
    if(ended)return startShot(0);
    if(playing)return pause();
    startShot(idx,offset>=items[idx].duration-0.05?0:offset);
  }

  items.forEach(it=>{
    if(!it.video)return;
    const v=it.video;
    v.addEventListener('ended',()=>{if(items[idx]===it)next();});
    v.addEventListener('error',()=>{if(!it.el.querySelector('.sp-card'))it.el.innerHTML=`<div class="sp-card"><small>原片加载失败</small><b>${esc(it.title||'')}</b><span>${esc(it.visual||'')}</span></div>`;it.video=null;});
  });

  controls.addEventListener('click',event=>{
    const action=event.target.closest('[data-sp]')?.dataset.sp;
    if(!action)return;
    if(action==='toggle')toggle();
    if(action==='prev'){ended=false;startShot(idx-1);}
    if(action==='next'){ended=false;if(idx<items.length-1)startShot(idx+1);else finish();}
    if(action==='restart'){ended=false;startShot(0);}
    if(action==='sound'){muted=!muted;items.forEach(it=>{if(it.video)it.video.muted=muted;});syncButtons();}
  });
  bigPlay.addEventListener('click',toggle);

  const onKey=event=>{
    if(event.target.matches('input,textarea'))return;
    if(event.key===' '){event.preventDefault();toggle();}
    if(event.key==='ArrowRight'){ended=false;startShot(idx+1);}
    if(event.key==='ArrowLeft'){ended=false;startShot(idx-1);}
  };
  root.addEventListener('keydown',onKey);
  root.tabIndex=0;

  startShot(0);pause();syncButtons();update();

  return {destroy(){destroyed=true;pauseClock();items.forEach(it=>{if(it.video){try{it.video.pause();it.video.removeAttribute('src');it.video.load();}catch(error){}}});root.removeEventListener('keydown',onKey);root.innerHTML='';}};
}
