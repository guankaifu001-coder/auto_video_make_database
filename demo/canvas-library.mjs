import {categoryLibrary,categoryOfAsset,categoryOfProduct,LIBRARY_CATEGORIES} from './library-category.mjs?v=20261209-studio-1';
export const canvasProductKey=p=>JSON.stringify([p.asin||p.ourPick?.asin||p.sku||p.name||'',p.market||p.ourPick?.site||'']);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const refs=s=>[...s.sources||[],...s.referenceSources||[]];
const eligible=a=>a&&a.confirmed&&!a.superseded&&a.origin!=='demo'&&(a.kind!=='S'||a.origin!=='own');
export function libraryChoices(state,kind,category){return (state.library||[]).filter(a=>eligible(a)&&a.kind===kind&&categoryOfAsset(a,refs(state),state.analysisRecords||{}).id===category);}
export function importedCanvasReferences(state){
 const key=canvasProductKey(state.product),current=categoryOfProduct(state.product).id;
 return (state.canvasReferenceImports||[]).filter(i=>i.productKey===key).flatMap(i=>{
  const a=(state.library||[]).find(x=>x.id===i.assetId);if(!eligible(a)||categoryOfAsset(a,refs(state),state.analysisRecords||{}).id!==i.categoryId)return [];
  return [{...a,canvasReferenceScope:key,referenceCategory:i.categoryId,crossCategoryReference:i.categoryId!==current}];
 });
}
export function canvasLibrary(state){
 const normal=categoryLibrary(state.library||[],state.product,refs(state),state.analysisRecords||{}),imports=importedCanvasReferences(state),map=new Map(normal.map(a=>[a.id,a]));
 for(const a of imports)map.set(a.id,a);return [...map.values()];
}
export function addCanvasReference(state,kind,category,id){
 if(!['H','S','C'].includes(kind)||!LIBRARY_CATEGORIES.some(c=>c.id===category&&c.id!=='unknown'))throw Error('请先选择明确的素材品类');
 const a=libraryChoices(state,kind,category).find(a=>a.id===id);if(!a)throw Error('这条素材未校对、已失效或不属于所选品类');
 if(a.sourceId&&!refs(state).some(s=>s.id===a.sourceId)){
  const source=a.sourceSnapshot||state.analysisRecords?.[a.analysisRef]?.sourceSnapshot;
  if(!source||source.id!==a.sourceId||source.rev!==a.sourceRev)throw Error('这条历史素材缺少可追溯原片，请先核对素材来源');
  state.referenceSources||=[];state.referenceSources.push(structuredClone(source));
 }
 state.canvasReferenceImports||=[];const item={assetId:id,categoryId:category,kind,productKey:canvasProductKey(state.product)};
 const old=state.canvasReferenceImports.find(x=>x.assetId===id&&x.productKey===item.productKey);if(old)Object.assign(old,item);else state.canvasReferenceImports.push(item);
 state.selection||={hook:'',selling:[],cta:''};state.selection.selling||=[];
 if(kind==='H')state.selection.hook=id;else if(kind==='C')state.selection.cta=id;else if(!state.selection.selling.includes(id))state.selection.selling.push(id);
 return a;
}
export function renderCanvasLibrary(state){
 const current=categoryOfProduct(state.product).id;
 return `<div class="canvas-library-toolbar">${[['H','补充钩子'],['S','补充参考卖点'],['C','补充收尾']].map(([kind,label])=>{
  const category=state.canvasLibraryCategories?.[kind]||current,choices=libraryChoices(state,kind,category);
  const options=LIBRARY_CATEGORIES.filter(c=>c.id!=='unknown').map(c=>`<option value="${c.id}" ${c.id===category?'selected':''}>${esc(c.label)}（${libraryChoices(state,kind,c.id).length}）</option>`).join('');
  return `<section><b>${label}</b><label>品类<select data-canvas-category="${kind}" aria-label="${label}品类">${options}</select></label><label>素材<select data-canvas-library="${kind}" aria-label="${label}素材"><option value="">${choices.length?'选择一条加入画布':'该品类暂无已校对素材'}</option>${choices.map(a=>`<option value="${esc(a.id)}">${esc(a.id+' · '+a.title)}</option>`).join('')}</select></label></section>`;
 }).join('')}</div>`;
}
