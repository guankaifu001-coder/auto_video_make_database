// A read-only preview. Opening a link never replaces the workbench's current editor.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roles={H:'钩子',S:'卖点 / 信息',C:'收尾'};
export function renderBatchResult(host,project,id){
 const s=project.state,assets=s.library.filter(a=>a.origin==='reverse'&&!a.superseded);
 const n=k=>assets.filter(a=>a.kind===k).length;
 const rows=s.sources.map((src,i)=>{
  const a=s.analyses[src.id],selected=assets.filter(r=>r.sourceId===src.id).sort((x,y)=>x.start-y.start);
  const notes=String(a?.notes||'');
  const warn=/口播.{0,25}(无法|不一致|听不清)|ASR.{0,25}(不一致|较差|碎片)/i.test(notes);
  return `<article class="cq-video-result"><b>原片 ${i+1}　${esc(src.id.replace(/^REV-/,''))}　${src.duration?esc(src.duration)+' 秒':''}</b>
   ${warn?'<p class="cq-warning">口播识别不可靠。可借鉴镜头和节奏，请核对原声后再引用原话。</p>':''}
   ${notes?'<details><summary>查看分析说明与不确定项</summary><p>'+esc(notes)+'</p></details>':''}
   <div class="cq-list">${selected.map(r=>`<details data-segment="${esc(r.id)}"><summary><span>${esc(r.id)}　${roles[r.kind]}</span><time>${esc(r.start)}–${esc(r.end)} s</time><strong>${esc(r.title)}</strong></summary>
    <div>${[['原话',r.text],['中文',r.translation],['画面',r.visual],['证据',r.evidence],['分析',r.reason]].filter(([,v])=>v).map(([k,v])=>'<p><b>'+k+'</b>　'+esc(v)+'</p>').join('')}
    ${/^https:\/\//.test(src.url)?'<a href="'+esc(src.url)+'#t='+Number(r.start)+','+Number(r.end)+'" target="_blank" rel="noreferrer">查看原片对应时间 ↗</a>':''}</div></details>`).join('')}</div>
   <button data-raw="${i}">下载反解 JSON</button></article>`;
 }).join('');
 host.innerHTML=`<div class="cq-result"><div class="cq-top"><h3>${esc(s.product.market)} · ${esc(s.product.asin)}　反解结果</h3><button data-cq="back">全部任务</button></div>
  <p>${esc(s.product.name)}</p><strong>${assets.length} 个片段　·　钩子 ${n('H')}　·　卖点 / 信息 ${n('S')}　·　收尾 ${n('C')}</strong>
  <div class="cq-top"><small>已入库 · 待核对原片和我方商品依据</small><div><button data-cq="open" data-id="${esc(id)}">打开素材库</button><button data-cq="plan" data-id="${esc(id)}">编排脚本</button></div></div>${rows}</div>`;
 host.querySelectorAll('[data-raw]').forEach(button=>button.onclick=()=>{
  const src=s.sources[Number(button.dataset.raw)],data=s.analyses[src.id];
  const href=URL.createObjectURL(new Blob([JSON.stringify(data.originalStructured,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=href;link.download=s.product.asin+'-'+src.id+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(href),3000);
 });
}
