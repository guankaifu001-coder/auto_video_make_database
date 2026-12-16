import {catalogVersions,recommendBatchItems,cachedProductImage} from './our-products.mjs?v=20261210-selection-1';
import {productFromVersion} from './product-context.mjs?v=20261210-evidence-1';
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function installPicker(host,stage){
 const options=catalogVersions(),selected=new Set();
 host.innerHTML=`<details class="cq-picker"><summary>批量选品 · 自动匹配 Kalodata 参考</summary>
  <p>按 ASIN、SKU 或商品名称搜索，可跨搜索勾选。按同类商品成交额排序，每个参考商品取一条视频，提交前可逐条取消。</p>
  <div class="cq-tools"><input type="search" aria-label="搜索批量商品" placeholder="输入 ASIN、SKU 或名称">
  <select aria-label="每款参考数"><option value="1">每款 1 条</option><option value="3">每款最多 3 条</option><option value="5">每款最多 5 条</option></select></div>
  <div class="cq-options"></div>
  <div class="cq-tools"><span data-qty></span><button data-use>匹配并加入待提交</button></div>
  <p data-results role="status"></p></details>`;
 const get=q=>host.querySelector(q);
 function count(){get('[data-qty]').textContent='已选 '+selected.size+' 个商品';get('[data-use]').disabled=!selected.size;}
 function render(){
  const q=get('input[type=search]').value.trim().toLowerCase().split(/[\s、,，]+/).filter(Boolean);
  const choices=options.map(({spu,version:v},idx)=>{
   if(q.length&&!q.some(term=>[v.asin,v.site,...v.skus||[],spu.spu,v.title,spu.title].join(' ').toLowerCase().includes(term)))return '';
   const url=cachedProductImage(v.images?.[0]);
   return `<label><input type="checkbox" data-bulk-product="${idx}" ${selected.has(idx)?'checked':''}>
    ${url?'<img loading="lazy" alt="" src="'+e(url)+'">':''}
    <span><b>${e(v.site)} · ${e(v.asin)}</b>　${e(spu.spu)}<br>${e(v.title||spu.title)}</span></label>`;
  }).filter(Boolean);
  get('.cq-options').innerHTML=choices.slice(0,80).join('')+(choices.length>80?'<p>仅列前 80 条，可输入更多关键词缩小范围。</p>':!choices.length?'<p>没有符合条件的商品。</p>':'');
  count();
 }
 get('input[type=search]').oninput=render;
 get('details').ontoggle=()=>{if(get('details').open)render();};
 get('.cq-options').onchange=ev=>{
  const id=+ev.target.dataset.bulkProduct;
  if(ev.target.checked)selected.add(id);else selected.delete(id);count();
 };
 get('[data-use]').onclick=()=>{
  const missing=[],batches=[];
  for(const index of selected){
   const product=productFromVersion(options[index]);
   const items=recommendBatchItems(product,Number(get('select').value));
   if(!items.length)missing.push(product.asin);
   else batches.push({product,items});
  }
  if(batches.length)stage(batches);
  get('[data-results]').textContent='已匹配 '+batches.length+' 款。'+(missing.length?'未找到同类视频，已跳过 '+missing.join('、'):'请在下方核对待提交的视频。');
  selected.clear();render();
  if(!missing.length)get('details').open=false;
 };
}
