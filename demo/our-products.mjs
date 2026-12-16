import {formatVideoDuration,knownVideoDuration} from './video-duration-label.mjs?v=20261210-duration-1';
import imageCache from './catalog/product-images.json' with {type:'json'};
import {matchingCandidates,mainProductImage} from './product-match.mjs?v=20261209-operator-1';
import ourProducts from './catalog/our-products.json' with {type:'json'};
import recommend from './catalog/recommend-gb-sofa.json' with {type:'json'};
import recommendPet from './catalog/recommend-GB-pet.json' with {type:'json'};
import recommendVanity from './catalog/recommend-GB-vanity.json' with {type:'json'};

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const money = (value, dash = '—') => { const n = Number(value); return value !== '' && value != null && Number.isFinite(n) ? n.toLocaleString('en-US', {maximumFractionDigits: 0}) : dash; };

export function firstVersion(spuCode){
  const category=ourProducts.categories.find(c=>(c.spus||[]).some(s=>s.spu===spuCode));
  if(!category)return null;
  const spu=category.spus.find(s=>s.spu===spuCode);
  const version=(spu.versions||[]).find(v=>v.asin)||(spu.versions||[])[0];
  return version?{spu,version,category:category.name}:null;
}

export function findVersion(spuCode, asin,site='',sku=''){
  for(const category of ourProducts.categories){
    const spu=(category.spus||[]).find(x=>x.spu===spuCode);
    if(!spu)continue;
    const version=asin?(spu.versions||[]).find(v=>v.asin===asin&&(!site||site===v.site)&&(!sku||v.skus?.includes(sku))):spu.versions?.[0];
    return version?{spu,version,category:category.name}:null;
  }
  return null;
}

const ALL_RECS=[recommend,recommendPet,recommendVanity];

export const CAND_WINDOWS=[['all','全部'],['3','近3天'],['7','近7天'],['14','近14天'],['30','近30天']];

function cutDate(win){
  if(!win||win==='all')return '';
  const d=new Date();
  d.setDate(d.getDate()-Number(win)+1);
  return d.toISOString().slice(0,10);
}

function itemDays(item){
  if(item.days&&typeof item.days==='object')return item.days;
  if(item.date)return {[String(item.date).slice(0,10)]:{gmv:Number(item.gmv)||0,sales:Number(item.sales)||0,videos:(item.videos||[]).map(v=>({url:v.url,cover:v.cover}))}};
  return {};
}

function windowView(item,cut){
  const days=itemDays(item);
  let gmv=0,sales=0;const videos=[];let last='';
  for(const [day,slot] of Object.entries(days)){
    if(cut&&day<cut)continue;
    gmv+=Number(slot.gmv)||0;
    sales+=Number(slot.sales)||0;
    if(day>last)last=day;
    for(const v of (slot.videos||[])){
      if(v&&v.url&&!videos.some(x=>x.url===v.url))videos.push({url:v.url,cover:v.cover||''});
    }
  }
  return {gmv,sales,videos,last,active:gmv>0||videos.length>0};
}
export function candidateVideos(item){
 const entries=[...(item.videos||[]),...Object.values(item.days||{}).flatMap(day=>day.videos||[])];
 return [...new Map(entries.filter(v=>v&&typeof v.url==='string').map(v=>[v.url,v])).values()];
}
export function filterCandidatePicks(product,picks){
 const items=product?.ourPick?matchingCandidates(product,ALL_RECS.flatMap(r=>r.items||[])).items:[];
 const urls=new Set(items.flatMap(item=>candidateVideos(item).map(v=>v.url).filter(Boolean)));
 return (picks||[]).filter(p=>p&&urls.has(p.url));
}
export function candidateById(videoId){
  for(const item of ALL_RECS.flatMap(r=>r.items||[])){
    for(const video of candidateVideos(item)){
      if(!video?.url)continue;
      const id=video.url.split('/').pop()?.replace('.mp4','');
      if(id===videoId)return {item,video};
    }
  }
  return null;
}

export function buildQueue(picks,product={}){
  const rows=(picks||[]).map(pick=>{
    const hit=candidateById(pick.id);
    if(!hit)return null;
    return {productId:hit.item.productId,title:hit.item.title,site:hit.item.site||hit.item.country,gmv:hit.item.gmv??hit.item.gmvTotal,videos:[{videoId:pick.id,url:pick.url||hit.video.url,status:'pending'}]};
  }).filter(Boolean);
  return {product:product.spu||'',generatedAt:new Date().toISOString(),source:'kalodata-selected-videos',count:rows.length,items:rows};
}


function imageCell(version,title){const image=mainProductImage(version);return `<span class="our-product-image">${image?`<img src="${esc(imageCache[image]||image)}" data-original-src="${esc(image)}" alt="${esc(title)}主图" loading="lazy" data-our-product-image><span class="our-image-fallback" hidden>主图暂不可用</span>`:'<span class="our-image-fallback">暂无主图</span>'}</span>`;}
function imageGallery(images){if(!images||!images.length)return '';return `<div class="our-gallery">${images.map((u,i)=>`<button type="button" class="our-thumb${i===0?' on':''}" data-action="set-main-image" data-index="${i}" title="${i===0?'当前主图':'设为主图'}"><img src="${esc(imageCache[u]||u)}" alt="图${i+1}" loading="lazy" data-product-gallery-image data-original-src="${esc(u)}"><span class="our-thumb-error" hidden>加载失败</span></button>`).join('')}</div>`;}
function productDetail(s){const facts=s.product.facts||[];const imgs=s.product.images||[];const specs=s.product.specs||{};return `<div class="product-detail"><div class="pd-section"><h4>产品事实（五点 / 规格）</h4>${facts.length?facts.map(f=>`<div class="pd-fact"><span>${esc(f.text)}</span><em>${esc(f.source||'')}</em>${f.text?`<button class="text" data-action="use-fact-asset" data-id="${esc(f.id)}">用作卖点素材</button>`:''}</div>`).join(''):'<p class="sub">还没有产品事实，请先选择产品。</p>'}</div><div class="pd-section"><h4>产品图片（${imgs.length} 张）</h4>${imgs.length?`<div class="pd-gallery">${imgs.map((u,i)=>`<figure><div class="pd-image-frame"><img src="${esc(imageCache[u]||u)}" alt="图${i+1}" loading="lazy" data-product-gallery-image data-original-src="${esc(u)}"><div class="product-image-fallback" hidden><span>图片加载失败，可能未同步或登录已失效</span><button type="button" data-action="retry-product-image" data-url="${esc(u)}">重试加载</button><a href="${esc(u)}" target="_blank" rel="noreferrer">查看原图</a></div></div><figcaption><button class="text" data-action="set-main-image" data-index="${i}">${i===0?'当前主图':'设主图'}</button><button class="text" data-action="use-image-asset" data-index="${i}" data-url="${esc(u)}">用作素材</button></figcaption></figure>`).join('')}</div>`:'<p class="sub">当前版本没有产品图。</p>'}</div>${Object.keys(specs).length?`<div class="pd-section"><h4>规格</h4><div class="pd-specs">${Object.entries(specs).slice(0,14).map(([k,v])=>`<span><b>${esc(k)}</b>${esc(String(v))}</span>`).join('')}</div></div>`:''}</div>`;}
function matchLabel(result){return `<span class="our-type-tag">${esc(result.type.label)}</span><span class="our-match-tag ${result.items.length?'has-match':'no-match'}">Kalodata · ${result.items.length?'同类参考 '+result.items.length+' 个':'无匹配'}</span>`;}

export function renderOurProducts(c){
  const state=c.state;
  const query=(state.ourQuery||'').trim().toLowerCase();
  const active=state.ourCategory||(ourProducts.categories.find(c=>c.name==='沙发类')||ourProducts.categories[0]||{}).name||'';
  const category=ourProducts.categories.find(x=>x.name===active)||ourProducts.categories[0];
  const all=(query?ourProducts.categories.flatMap(cat=>cat.spus||[]):category?.spus||[]).filter(spu=>!query||`${spu.spu} ${spu.title} ${(spu.versions||[]).map(v=>[v.asin,v.site,v.title,v.titleOriginal,...v.skus||[]].join(" ")).join(" ")}`.toLowerCase().includes(query));
  const limit=Number(state.ourLimit)||8;
  const spus=all.slice(0,limit);
  const picked=state.product?.ourPick;
  const pickedVersion=picked?findVersion(picked.spu,picked.asin,picked.site,state.product.sku)?.version:null;
  const selectedMatch=matchingCandidates(state.product,ALL_RECS.flatMap(r=>r.items||[]));
  const summary=picked?`<div class="our-picked">${imageCell(pickedVersion||{},state.product.name)}<div class="our-picked-info"><b>已选：${esc(state.product.name)}</b><span>${esc(picked.spu)} · ${esc(picked.site)} · ${esc(picked.asin)}</span><span>事实 ${state.product.facts?.length||0} 条 · 图片 ${state.product.images?.length||0} 张</span><span class="our-match-tags">${matchLabel(selectedMatch)}</span>${imageGallery(state.product.images||[])}<button class="text our-detail-toggle" data-action="toggle-product-detail">${state.ourDetail?'收起产品详情':'查看产品详情（卖点 / 规格 / 图库）'}</button>${state.ourDetail?productDetail(state):''}</div></div>`:'';
  const rows=spus.map(spu=>{
    const isPicked=!!picked&&picked.spu===spu.spu;
    const exact=query&&(spu.versions||[]).find(v=>[v.asin,...v.skus||[]].some(x=>String(x).toLowerCase()===query));
    const version=exact||(isPicked?(spu.versions||[]).find(v=>v.asin===picked.asin&&v.site===picked.site):null)||firstVersion(spu.spu)?.version||{};
    const matched=matchingCandidates({title:version.title||spu.title,titleOriginal:version.titleOriginal},ALL_RECS.flatMap(r=>r.items||[]));
    const versions=(spu.versions||[]).map(v=>{
      const related=spu.versions.filter(a=>a.asin===v.asin&&a.site===v.site);
      const variant=related.length>1;
      const active=related.find(a=>a.skus?.includes(state.product?.sku))||related[0];
      const on=isPicked&&v===active&&picked.asin===v.asin&&picked.site===v.site;
      return `<button class="text site-btn${on?' active':''}" data-action="pick-our-product" data-site="${esc(v.site)}" data-sku="${esc(variant?v.skus?.[0]:'')}" data-id="${esc(spu.spu)}::${esc(v.asin)}" aria-pressed="${on?'true':'false'}">${esc(v.site)} ${esc(v.asin)}${v.price&&!/暂无售价/.test(v.price)?' · '+esc(v.price):''}${on?' ✓':''}${variant?`<small style="display:block">SKU ${esc(v.skus.join(' / '))}</small>`:''}</button>`;
    }).join('')||'<span class="sub">没有版本</span>';
    return `<div class="our-row${isPicked?' is-picked':''}" data-action="pick-spu" data-id="${esc(spu.spu)}" data-exact-asin="${esc(exact?.asin||'')}" data-site="${esc(exact?.site||'')}" data-sku="${esc(exact?.skus?.[0]||'')}" tabindex="0" role="button" aria-pressed="${isPicked?'true':'false'}" title="${esc(spu.title||'')}">
      ${imageCell(version,version.title||spu.title)}<b class="our-code">${esc(spu.spu)}</b>
      <span class="our-title"><span class="our-product-title">${esc(spu.title||'（无标题）')}</span><span class="our-match-tags">${matchLabel(matched)}</span></span>
      <span class="our-vers">${versions}</span>
    </div>`;
  }).join('')||'<div class="empty">没有匹配的产品。</div>';
  const more=all.length>limit
    ? `<button class="text our-more" data-action="our-more">显示更多（还有 ${all.length-limit} 个）</button>`
    : (limit>8?`<button class="text our-more" data-action="our-more">收起</button>`:'');
  return `<section id="our-products-panel"><div class="panel-head"><div><h2>选择我方商品</h2><div class="sub">${query?'跨品类找到 '+all.length+' 个 SPU':'共 '+esc(category?.spuCount||0)+' 个 SPU'}，点击对应站点的 ASIN 选择商品。</div></div></div><div class="body our-products">
    <div class="filters"><div class="tabs">${ourProducts.categories.map(c=>`<button class="${!query&&c.name===active?'active':''}" data-action="our-cat" data-id="${esc(c.name)}">${esc(c.name)} ${c.spuCount}</button>`).join('')}</div><input type="search" id="our-query" value="${esc(state.ourQuery||'')}" placeholder="跨品类搜索 SPU、SKU、ASIN 或商品名" aria-label="搜索我们的产品"></div>
    ${summary}
    <div class="our-table-head"><span>商品</span><span>SPU</span><span>商品名称与同类参考</span><span>选择站点与 ASIN</span></div><div class="our-list">${rows}</div>
    <div class="our-list-foot"><span class="sub">显示 ${spus.length} / ${all.length} 个</span>${more}</div>
  </div></section>`;
}

export function renderCandidates(c){
  const s=c.state;
  const valid=filterCandidatePicks(s.product,s.candidatePicks||[]);
  const picks=valid.length===1?valid:[];
  const pickIds=new Set(picks.map(x=>x.id));
  const product=s.product||{};
  const pick=product.ourPick||null;
  const match=matchingCandidates(product,ALL_RECS.flatMap(r=>r.items||[]));
  const want=match.type.label+(match.near?' · 同类目近似':'');
  const win=s.candWindow||'all';
  const cut=cutDate(win);
  const rows=pick?match.items.map(item=>({item,view:windowView(item,cut)})).filter(r=>r.view.active):[];
  rows.sort((a,b)=>b.view.gmv-a.view.gmv);
  const all=rows;
  const pageSize=12;
  const pageCount=Math.max(1,Math.ceil(all.length/pageSize));
  const page=Math.min(Math.max(1,Number(s.candPage)||1),pageCount);
  const items=all.slice((page-1)*pageSize,page*pageSize);
  const winLabel=(CAND_WINDOWS.find(w=>w[0]===win)||['','全部'])[1];
  const cards=items.map(({item,view},i)=>{
    const videos=view.videos.slice(0,3);
    const thumbs=videos.map((v,k)=>{
      const vid=(v.url||'').split('/').pop().replace('.mp4','');
      const on=pickIds.has(vid);
      const bad=v.status&&v.status!=='ok';
      return `<figure class="cand-video${on?' is-picked':''}${bad?' is-bad':''}" data-action="preview-candidate" data-id="${esc(vid)}" data-url="${esc(v.url)}" data-cover="${esc(v.cover||'')}" title="点击预览视频${k+1}">
        <img src="${esc(v.cover||'')}" alt="视频${k+1}封面" loading="lazy">
        <span class="play">▶</span>
        <label class="pickbox" title="只使用这一条视频"><input type="radio" name="kalodata-reference" aria-label="选择视频 ${esc(vid)}" data-action="pick-video" data-id="${esc(vid)}" data-product-id="${esc(item.product_id||item.productId||item.id||'')}" data-product-title="${esc(item.title||'')}" data-url="${esc(v.url)}" ${on?'checked':''}><span>选这条</span></label>
        <figcaption>${bad?'链接不可用':'视频'+(k+1)}</figcaption><span class="cand-duration" data-candidate-duration="${esc(v.url)}" aria-label="视频总时长">${formatVideoDuration(v.duration||knownVideoDuration(v.url))}</span>
      </figure>`;
    }).join('');
    return `<article class="cand">
      <div class="cand-main">
        ${item.image?`<img class="cand-cover" src="${esc(item.image)}" alt="" loading="lazy">`:''}
        <div class="cand-info">
          <div class="cand-top"><span class="chip">${esc(item.country||'GB')}</span><span class="chip">${money(item.price)}</span><span class="chip">GMV ${money(view.gmv)}</span><span class="chip">${esc(view.sales)} 件</span><span class="chip soft">${esc(winLabel)}</span></div>
          <h3>${esc(item.title||'')}</h3>
          <div class="cand-meta"><span class="our-type-tag">匹配：${esc(want)}</span> · ${esc((item.category||'').split('/').pop())} · 上架 ${esc((item.listedAt||'').slice(0,10)||'-')} · 最近 ${esc(view.last||'-')} · ${videos.length} 条视频</div>
        </div>
      </div>
      <div class="cand-videos">${thumbs||'<p class="sub">这个时间窗口内没有视频记录</p>'}</div>
    </article>`;
  }).join('');
  const sites=[...new Set(items.map(({item})=>item.country||item.site).filter(Boolean))].join(' / ');
  const head=pick?`<div class="cand-picked-product">为「${esc(product.name)}」匹配 <span class="tiny">产品标签：${esc(want)} · ${sites?'候选站点 '+esc(sites):'当前候选库无对应类型'} · 同产品类型参考</span></div>`:'<div class="cand-picked-product">请先选择我们的产品，再展示对应类型的候选。</div>';

  const pageBtn=n=>`<button type="button" class="${n===page?'active':''}" data-action="cand-page" data-page="${n}" aria-current="${n===page?'page':'false'}">${n}</button>`;
  let nums=[];
  if(pageCount<=9){for(let n=1;n<=pageCount;n++)nums.push(pageBtn(n));}
  else{nums.push(pageBtn(1));if(page>3)nums.push('<span class="cand-gap">…</span>');for(let n=Math.max(2,page-1);n<=Math.min(pageCount-1,page+1);n++)nums.push(pageBtn(n));if(page<pageCount-2)nums.push('<span class="cand-gap">…</span>');nums.push(pageBtn(pageCount));}
  const pager=all.length?`<div class="cand-pager"><button type="button" class="cand-step" data-action="cand-page" data-page="${page-1}" ${page<=1?'disabled':''}>‹ 上一页</button><div class="cand-nums">${nums.join('')}</div><button type="button" class="cand-step" data-action="cand-page" data-page="${page+1}" ${page>=pageCount?'disabled':''}>下一页 ›</button><span class="sub">共 ${all.length} 个商品 · 第 ${page}/${pageCount} 页</span></div>`:'';

  return `<div class="panel-head" id="candidates-panel"><div><h2>同类爆款视频参考</h2><div class="sub">按商品成交额排序。点封面播放，点「选这条」确定一条参考。</div></div><div class="cand-tools">${CAND_WINDOWS.map(([value,label])=>`<button type="button" class="cand-win${value===win?' active':''}" data-action="cand-window" data-window="${value}">${label}</button>`).join('')}<span class="chip">${esc(want)} · ${all.length} 个商品</span></div></div>
  <div class="body candidates-inline">${head}<div class="cand-grid">${cards||`<div class="empty candidate-no-match"><b>${pick?(match.items.length?'该时间窗口没有数据':'无匹配商品'):'未选择产品'}</b><p>${pick?`「${esc(want)}」在「${esc(winLabel)}」窗口内没有可用的 Kalodata 记录，换一个时间窗口试试。`:'请选择上方产品。'}</p></div>`}</div>
  ${pager}
  <div class="cand-foot single-foot" ${picks.length?'':'hidden'}><span><b id="cand-count">${picks.length}</b> 条参考　<span data-video-selected>${esc(picks[0]?.id||'')}</span></span><div class="actions">
  <button type="button" class="text" data-action="clear-queue">取消选择</button>
  <button type="button" data-action="go-decompose" ${picks.length?'':'disabled'}>手动回填</button>
  <button type="button" class="primary" data-cq="add">反解这条视频 →</button></div></div>
  </div>`;
}

export const cachedProductImage=url=>imageCache[url]||'';


// Use the same type match and dated GMV totals as the individual candidate browser.
export function catalogVersions(){
 return ourProducts.categories.flatMap(category=>(category.spus||[]).flatMap(spu=>(spu.versions||[])
  .filter(v=>v.asin&&v.site).map(version=>({spu,version,category:category.name}))));
}
export function recommendBatchItems(product,limit=1,window='all'){
 const result=matchingCandidates(product,ALL_RECS.flatMap(r=>r.items||[])),cut=cutDate(window);
 const sorted=result.items.map(item=>({item,view:windowView(item,cut)})).filter(r=>r.view.active).sort((a,b)=>b.view.gmv-a.view.gmv);
 const seen=new Set(),items=[];
 for(const {item,view} of sorted){
  const v=view.videos.find(x=>/^https:\/\/live\.kalowave\.cn\/video\/\d+\.mp4$/.test(x.url)&&!seen.has(x.url)&&!(item.videos||[]).some(orig=>orig.url===x.url&&orig.status&&orig.status!=='ok'));
  if(!v)continue;
  seen.add(v.url);
  items.push({videoId:v.url.split('/').at(-1).slice(0,-4),url:v.url,title:item.title||'Kalodata 同类参考'});
  if(items.length>=limit)break;
 }
 return items;
}
