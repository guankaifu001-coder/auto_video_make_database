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

export function findVersion(spuCode, asin){
  for(const category of ourProducts.categories){
    const spu=(category.spus||[]).find(x=>x.spu===spuCode);
    if(!spu)continue;
    const version=asin?(spu.versions||[]).find(v=>v.asin===asin):spu.versions?.[0];
    return version?{spu,version,category:category.name}:null;
  }
  return null;
}

const ALL_RECS=[recommend,recommendPet,recommendVanity];
export function filterCandidatePicks(product,picks){
 const items=product?.ourPick?matchingCandidates(product,ALL_RECS.flatMap(r=>r.items||[])).items:[];
 const urls=new Set(items.flatMap(item=>(item.videos||[]).map(v=>v.url).filter(Boolean)));
 return (picks||[]).filter(p=>p&&urls.has(p.url));
}
export function candidateById(videoId){
  for(const item of ALL_RECS.flatMap(r=>r.items||[])){
    for(const video of item.videos||[]){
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
    return {productId:hit.item.productId,title:hit.item.title,site:hit.item.site,gmv:hit.item.gmv,videos:[{videoId:pick.id,url:pick.url||hit.video.url,status:'pending'}]};
  }).filter(Boolean);
  return {product:product.spu||'',generatedAt:new Date().toISOString(),source:'kalodata-selected-videos',count:rows.length,items:rows};
}


function imageCell(version,title){const image=mainProductImage(version);return `<span class="our-product-image">${image?`<img src="${esc(imageCache[image]||image)}" data-original-src="${esc(image)}" alt="${esc(title)}主图" loading="lazy" data-our-product-image><span class="our-image-fallback" hidden>主图暂不可用</span>`:'<span class="our-image-fallback">暂无主图</span>'}</span>`;}
function imageGallery(images){if(!images||!images.length)return '';return `<div class="our-gallery">${images.map((u,i)=>`<button type="button" class="our-thumb${i===0?' on':''}" data-action="set-main-image" data-index="${i}" title="${i===0?'当前主图':'设为主图'}"><img src="${esc(imageCache[u]||u)}" alt="图${i+1}" loading="lazy" onerror="this.style.visibility='hidden'"></button>`).join('')}</div>`;}
function productDetail(s){const facts=s.product.facts||[];const imgs=s.product.images||[];const specs=s.product.specs||{};return `<div class="product-detail"><div class="pd-section"><h4>产品事实（五点 / 规格）</h4>${facts.length?facts.map(f=>`<div class="pd-fact"><span>${esc(f.text)}</span><em>${esc(f.source||'')}</em>${f.text?`<button class="text" data-action="use-fact-asset" data-id="${esc(f.id)}">用作卖点素材</button>`:''}</div>`).join(''):'<p class="sub">还没有产品事实，请先选择产品。</p>'}</div><div class="pd-section"><h4>产品图片（${imgs.length} 张）</h4>${imgs.length?`<div class="pd-gallery">${imgs.map((u,i)=>`<figure><img src="${esc(imageCache[u]||u)}" alt="图${i+1}" loading="lazy" onerror="this.style.visibility='hidden'"><figcaption><button class="text" data-action="set-main-image" data-index="${i}">${i===0?'当前主图':'设主图'}</button><button class="text" data-action="use-image-asset" data-index="${i}" data-url="${esc(u)}">用作素材</button></figcaption></figure>`).join('')}</div>`:'<p class="sub">当前版本没有产品图。</p>'}</div>${Object.keys(specs).length?`<div class="pd-section"><h4>规格</h4><div class="pd-specs">${Object.entries(specs).slice(0,14).map(([k,v])=>`<span><b>${esc(k)}</b>${esc(String(v))}</span>`).join('')}</div></div>`:''}</div>`;}
function matchLabel(result){return `<span class="our-type-tag">${esc(result.type.label)}</span><span class="our-match-tag ${result.items.length?'has-match':'no-match'}">Kalodata · ${result.items.length?'同类参考 '+result.items.length+' 个':'无匹配'}</span>`;}

export function renderOurProducts(c){
  const state=c.state;
  const query=(state.ourQuery||'').trim().toLowerCase();
  const active=state.ourCategory||(ourProducts.categories.find(c=>c.name==='沙发类')||ourProducts.categories[0]||{}).name||'';
  const category=ourProducts.categories.find(x=>x.name===active)||ourProducts.categories[0];
  const all=(category?.spus||[]).filter(spu=>!query||`${spu.spu} ${spu.title}`.toLowerCase().includes(query));
  const limit=Number(state.ourLimit)||8;
  const spus=all.slice(0,limit);
  const picked=state.product?.ourPick;
  const pickedVersion=picked?findVersion(picked.spu,picked.asin)?.version:null;
  const selectedMatch=matchingCandidates(state.product,ALL_RECS.flatMap(r=>r.items||[]));
  const summary=picked?`<div class="our-picked">${imageCell(pickedVersion||{},state.product.name)}<div class="our-picked-info"><b>已选：${esc(state.product.name)}</b><span>${esc(picked.spu)} · ${esc(picked.site)} · ${esc(picked.asin)}</span><span>事实 ${state.product.facts?.length||0} 条 · 图片 ${state.product.images?.length||0} 张</span><span class="our-match-tags">${matchLabel(selectedMatch)}</span>${imageGallery(state.product.images||[])}<button class="text our-detail-toggle" data-action="toggle-product-detail">${state.ourDetail?'收起产品详情':'查看产品详情（卖点 / 规格 / 图库）'}</button>${state.ourDetail?productDetail(state):''}</div></div>`:'<div class="our-picked empty-pick">还没有选我们的产品；点一行选中它，脚本里的“产品事实”会替换成真实资料。</div>';
  const rows=spus.map(spu=>{
    const isPicked=!!picked&&picked.spu===spu.spu;
    const version=(isPicked?(spu.versions||[]).find(v=>v.asin===picked.asin&&v.site===picked.site):null)||firstVersion(spu.spu)?.version||{};
    const matched=matchingCandidates({title:version.title||spu.title,titleOriginal:version.titleOriginal},ALL_RECS.flatMap(r=>r.items||[]));
    const versions=(spu.versions||[]).map(v=>{
      const on=isPicked&&picked.asin===v.asin&&picked.site===v.site;
      return `<button class="text site-btn${on?' active':''}" data-action="pick-our-product" data-id="${esc(spu.spu)}::${esc(v.asin)}" aria-pressed="${on?'true':'false'}">${esc(v.site)} ${esc(v.asin)}${v.price?' · '+esc(v.price):''}${on?' ✓':''}</button>`;
    }).join('')||'<span class="sub">没有版本</span>';
    return `<div class="our-row${isPicked?' is-picked':''}" data-action="pick-spu" data-id="${esc(spu.spu)}" tabindex="0" role="button" aria-pressed="${isPicked?'true':'false'}" title="${esc(spu.title||'')}">
      ${imageCell(version,version.title||spu.title)}<b class="our-code">${esc(spu.spu)}</b>
      <span class="our-title"><span class="our-product-title">${esc(spu.title||'（无标题）')}</span><span class="our-match-tags">${matchLabel(matched)}</span></span>
      <span class="our-vers">${versions}</span>
    </div>`;
  }).join('')||'<div class="empty">没有匹配的产品。</div>';
  const more=all.length>limit
    ? `<button class="text our-more" data-action="our-more">显示更多（还有 ${all.length-limit} 个）</button>`
    : (limit>8?`<button class="text our-more" data-action="our-more">收起</button>`:'');
  return `<section id="our-products-panel"><div class="panel-head"><div><h2>选择我方商品</h2><div class="sub">共 ${esc(category?.spuCount||0)} 个 SPU；点一行选中，右侧可切换站点版本。</div></div><span class="chip">我方商品资料</span></div><div class="body our-products">
    <div class="filters"><div class="tabs">${ourProducts.categories.map(c=>`<button class="${c.name===active?'active':''}" data-action="our-cat" data-id="${esc(c.name)}">${esc(c.name)} ${c.spuCount}</button>`).join('')}</div><input type="search" id="our-query" value="${esc(state.ourQuery||'')}" placeholder="搜 SPU 编码或标题（如 SF24-0770）" aria-label="搜索我们的产品"></div>
    ${summary}
    <div class="our-list">${rows}</div>
    <div class="our-list-foot"><span class="sub">显示 ${spus.length} / ${all.length} 个</span>${more}</div>
  </div></section>`;
}

export function renderCandidates(c){
  const s=c.state;
  const picks=filterCandidatePicks(s.product,s.candidatePicks||[]);
  const pickIds=new Set(picks.map(x=>x.id));
  const product=s.product||{};
  const pick=product.ourPick||null;
  const match=matchingCandidates(product,ALL_RECS.flatMap(r=>r.items||[]));
  const want=match.type.label+(match.near?' · 同类目近似':'');
  const items=pick?match.items.slice(0,12):[];
  const cards=items.map((item,i)=>{
    const videos=(item.videos||[]).filter(v=>v&&v.url);
    const thumbs=videos.map((v,k)=>{
      const vid=(v.url||'').split('/').pop().replace('.mp4','');
      const on=pickIds.has(vid);
      const bad=v.status&&v.status!=='ok';
      return `<figure class="cand-video${on?' is-picked':''}${bad?' is-bad':''}" data-action="preview-candidate" data-id="${esc(vid)}" data-url="${esc(v.url)}" data-cover="${esc(v.cover||'')}" title="点击预览视频${k+1}">
        <img src="${esc(v.cover||'')}" alt="视频${k+1}封面" loading="lazy">
        <span class="play">▶</span>
        <label class="pickbox" title="勾选这一条去拆解"><input type="checkbox" data-action="pick-video" data-id="${esc(vid)}" data-product-id="${esc(item.product_id||item.productId||item.id||'')}" data-product-title="${esc(item.title||'')}" data-url="${esc(v.url)}" ${on?'checked':''}><span>选</span></label>
        <figcaption>${bad?'链接不可用':'视频'+(k+1)}</figcaption><span class="cand-duration" data-candidate-duration="${esc(v.url)}" aria-label="视频总时长">${formatVideoDuration(v.duration||knownVideoDuration(v.url))}</span>
      </figure>`;
    }).join('');
    return `<article class="cand">
      <div class="cand-main">
        ${item.image?`<img class="cand-cover" src="${esc(item.image)}" alt="" loading="lazy">`:''}
        <div class="cand-info">
          <div class="cand-top"><span class="chip">${esc(item.country||'GB')}</span><span class="chip">${money(item.price)}</span><span class="chip">GMV ${money(item.gmv)}</span><span class="chip">${esc(item.sales??'-')} 件</span></div>
          <h3>${esc(item.title||'')}</h3>
          <div class="cand-meta"><span class="our-type-tag">匹配：${esc(want)}</span> · ${esc((item.category||'').split('/').pop())} · 上架 ${esc((item.listedAt||'').slice(0,10)||'-')} · ${videos.length} 条视频</div>
        </div>
      </div>
      <div class="cand-videos">${thumbs||'<p class="sub">这条商品没有可取视频</p>'}</div>
    </article>`;
  }).join('');
  const sites=[...new Set(items.map(i=>i.country||i.site).filter(Boolean))].join(' / ');
  const head=pick?`<div class="cand-picked-product">为「${esc(product.name)}」匹配 <span class="tiny">产品标签：${esc(want)} · ${sites?'候选站点 '+esc(sites):'当前候选库无对应类型'} · 同产品类型参考</span></div>`:'<div class="cand-picked-product">请先选择我们的产品，再展示对应类型的候选。</div>';

  return `<div class="panel-head" id="candidates-panel"><div><h2>同类爆款视频参考</h2><div class="sub">按成交额排序；点封面可预览，勾选其中的视频后「去拆解」跳到第 2 步。</div></div><span class="chip">${esc(want)} · ${items.length} 个商品</span></div>
  <div class="body candidates-inline">${head}<div class="cand-grid">${cards||`<div class="empty candidate-no-match"><b>${pick?'无匹配商品':'未选择产品'}</b><p>${pick?`当前已加载的 Kalodata 候选数据中，没有「${esc(want)}」类型商品。`:'请选择上方产品。'}</p></div>`}</div>
  <div class="cand-foot"><span>已选 <b id="cand-count">${picks.length}</b> 条视频</span><div class="actions"><button type="button" class="primary" data-action="go-decompose" ${picks.length?'':'disabled'}>去拆解 →</button><button data-action="download-queue">下载反解队列 JSON</button><button class="text" data-action="clear-queue">清空勾选</button></div></div>
  <p class="sub">勾选后进入第2步，复制指令到即梦新对话进行反解，再把完整JSON粘回工作台。当前采用人工免费交接，登录及免费条件以即梦页面为准。</p></div>`;
}

export const cachedProductImage=url=>imageCache[url]||'';
