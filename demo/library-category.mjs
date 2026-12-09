import {productType,PRODUCT_TYPES} from './product-match.mjs?v=20261209-operator-1';
export const LIBRARY_CATEGORIES=[...PRODUCT_TYPES,{id:'unknown',label:'待归类'}];
const known=id=>LIBRARY_CATEGORIES.find(x=>x.id===id);
export function categoryOfProduct(p={}){
 const t=productType(p);if(t.id!=='unknown')return t;
 for(const text of [p.category,p.ourPick?.category]){const type=productType({title:text||''});if(type.id!=='unknown')return type;}
 return {id:'unknown',label:'待识别品类'};
}
export function categoryOfAsset(a={},sources=[],records={}){
 if(a.categoryKey&&known(a.categoryKey))return known(a.categoryKey);
 const source=a.sourceSnapshot||sources.find(s=>s.id===a.sourceId)||{},record=records[a.analysisRef]||{},structured=record.originalStructured||record.record||{};
 const candidates=[source,a.createdForProduct||{},a.productSnapshot||{},{name:structured.product||structured.product_reported||record.product,category:structured.category||record.category},{name:'',category:a.category}];
 for(const p of candidates){const t=categoryOfProduct(p);if(t.id!=='unknown')return t;}
 // Titles may describe a hook, so do not scan original/adapted copy or default to the active product.
 const titleType=productType({title:a.title||''});return titleType.id!=='unknown'?titleType:{id:'unknown',label:'待归类'};
}
export function categoryLibrary(library,product,sources=[],records={},categoryId=null){
 const id=categoryId??categoryOfProduct(product).id;if(id==='unknown'&&categoryId==null)return [];
 return library.filter(a=>!a.superseded&&categoryOfAsset(a,sources,records).id===id);
}
export function recipeCategoryIssues(recipe,product,sources=[],records={}){
 const type=categoryOfProduct(product);if(type.id==='unknown')return ['当前商品品类未识别，请先确认商品类型'];
 const issues=[];const snapshot=recipe.productSnapshot?categoryOfProduct(recipe.productSnapshot):null;
 if(snapshot&&snapshot.id!=='unknown'&&snapshot.id!==type.id)issues.push('组合属于其他商品品类');
 for(const {asset} of recipe.parts||[]){const t=categoryOfAsset(asset,sources,records);const key=JSON.stringify([product.asin||product.ourPick?.asin||product.sku||product.name||'',product.market||product.ourPick?.site||'']);const explicit=asset.canvasReferenceScope===key&&asset.referenceCategory===t.id&&t.id!=='unknown'&&asset.origin!=='demo'&&(asset.kind!=='S'||asset.origin!=='own');if(t.id!==type.id&&!explicit)issues.push(`${asset.id}属于${t.label}，不适用于当前${type.label}`);}
 return issues;
}
export function categoryRecipes(recipes,product,sources=[],records={}){return recipes.filter(r=>r.parts?.length&&!recipeCategoryIssues(r,product,sources,records).length);}
export function cleanCategorySelection(selection={},library,product,sources=[],records={},extraIds=[]){
 const valid=new Set([...extraIds,...categoryLibrary(library,product,sources,records).map(a=>a.id)]);
 return {hook:valid.has(selection.hook)?selection.hook:'',selling:(selection.selling||[]).filter(id=>valid.has(id)),cta:valid.has(selection.cta)?selection.cta:''};
}
export function syncCategoryState(state){
 const sources=[...state.sources||[],...state.referenceSources||[]],records=state.analysisRecords||{};
 const p=state.product||{},key=JSON.stringify([p.asin||p.ourPick?.asin||p.sku||p.name||'',p.market||p.ourPick?.site||'']);
 const extra=(state.canvasReferenceImports||[]).filter(i=>i.productKey===key).filter(i=>{const a=(state.library||[]).find(a=>a.id===i.assetId);return a&&a.confirmed&&!a.superseded&&a.origin!=='demo'&&(a.kind!=='S'||a.origin!=='own')&&categoryOfAsset(a,sources,records).id===i.categoryId;}).map(i=>i.assetId);
 state.selection=cleanCategorySelection(state.selection,state.library||[],state.product,sources,records,extra);
 if(state.activeRecipe){const r=(state.recipes||[]).find(x=>x.id===state.activeRecipe);if(!r||recipeCategoryIssues(r,state.product,sources,records).length)state.activeRecipe=null;}
}
