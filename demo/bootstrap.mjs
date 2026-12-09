// Read the current release independently of the URL of an already open tab.
async function release(){const r=await fetch(`build.json?t=${Date.now()}`,{cache:'no-store'});if(!r.ok)throw Error('版本读取失败');return r.json();}
try{
 const build=await release();
 const style=document.querySelector('link[rel="stylesheet"]');style.href=`style.css?v=${encodeURIComponent(build.version)}`;
 await import(`./studio.mjs?v=${encodeURIComponent(build.version)}`);
 const status=document.createElement('div');status.id='workbench-version';status.style.cssText='padding:8px 24px;background:#edf5f0;color:#245e49;font:12px/1.8 sans-serif;display:flex;gap:16px;align-items:center;flex-wrap:wrap';
 const label=document.createElement('span');label.textContent=`当前页面：${build.label}（${build.version}）`;
 const refresh=document.createElement('button');refresh.textContent='刷新到最新版';refresh.onclick=()=>location.reload();status.append(label,refresh);document.body.prepend(status);
 async function check(){try{const latest=await release();if(latest.version!==build.version){label.textContent='工作台有更新，请保存当前编辑后，点击刷新到最新版。';status.style.background='#fff2d7';}}catch{}}
 setInterval(check,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
}catch(e){document.querySelector('#app').textContent='工作台加载失败，请刷新重试。';console.error(e);}
