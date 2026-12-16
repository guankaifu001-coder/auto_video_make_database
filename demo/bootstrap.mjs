// Read the current release independently of the URL of an already open tab.
async function release(){const r=await fetch(`build.json?t=${Date.now()}`,{cache:'no-store'});if(!r.ok)throw Error('版本读取失败');return r.json();}
try{
 const [build]=await Promise.all([release(),import('./video-pause.mjs?v=20261211-pause-1'),import('./jimeng-launcher.mjs?v=20261211-native-1')]);
 const style=document.querySelector('link[rel="stylesheet"]');style.href=`style.css?v=${encodeURIComponent(build.version)}`;
 await import(`./studio.mjs?v=${encodeURIComponent(build.version)}`);
 const status=document.createElement('details');status.id='workbench-version';const summary=document.createElement('summary');summary.textContent='版本与更新';status.append(summary);
 const label=document.createElement('span');label.textContent=`当前页面：${build.label}（${build.version}）`;
 const refresh=document.createElement('button');refresh.textContent='刷新到最新版';refresh.onclick=()=>location.reload();status.append(label,refresh);document.body.prepend(status);
 async function check(){try{const latest=await release();if(latest.version!==build.version){label.textContent='工作台有更新，请保存当前编辑后，点击刷新到最新版。';status.classList.add('has-update');summary.textContent='有新版本可用';}}catch{}}
 setInterval(check,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
}catch(e){document.querySelector('#app').innerHTML='<section style="max-width:680px;margin:60px auto;padding:24px;background:white;color:#23364e"><h2>工作台未加载完成</h2><p>在运行工作台的电脑上，双击「打开视频工作台.cmd」，等前后台就绪后再试。原来的项目和草稿会保留。</p><a href="./?reload='+Date.now()+'">重新打开工作台</a>　<a href="operator-manual.html">查看图文说明书</a></section>';console.error(e);}
