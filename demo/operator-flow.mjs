import {adaptationContext,assessmentIssues} from './segment-flow.mjs?v=20261209-match-1';
import {recipeConnectionIssues,matchProductKey} from './selling-match.mjs?v=20261209-match-1';
import {categoryLibrary,categoryRecipes} from './library-category.mjs?v=20261209-studio-1';
export const roleName={H:'钩子',S:'卖点',C:'收尾'};
export function referenceInputIssues(recipe,library=[],sources=[]){
 const issues=[];
 for(const {asset} of recipe?.parts||[]){
  const latest=library.find(a=>a.id===asset.id);
  if(!latest||latest.superseded)issues.push(asset.id+'参考已撤换，请回到参考组合重新选择');
  else if(latest.rev!==asset.rev)issues.push(asset.id+'参考已更新，请重新准备评估任务');
  if(!latest?.confirmed||!asset.confirmed||asset.origin==='demo')issues.push(asset.id+'请先在素材库校对这个参考');
  if(asset.sourceId){const src=sources.find(x=>x.id===asset.sourceId);if(!src||src.rev!==asset.sourceRev)issues.push(asset.id+'原视频已变化，请重新核对来源');}
 }
 return [...new Set(issues)];
}
export function selectedClip(segment,choices={}){const chosen=choices[segment.id]||{};return segment.versions.find(v=>v.id===chosen.clipId)||segment.versions.find(v=>v.reviewed)||segment.versions[0];}
export function matchReturnedFile(name,segments,product={}){
 const upper=String(name||'').toUpperCase();
 const asin=String(product.asin||'').toUpperCase(),asins=[...upper.matchAll(/(?:^|[^A-Z0-9])(B0[A-Z0-9]{8})(?=$|[^A-Z0-9])/g)].map(x=>x[1]);if(asin&&asins.some(x=>x!==asin))return '';
 const sites=[...upper.matchAll(/(?:^|[_-])(UK|GB|DE|FR|ES|IT)(?=[_-]|$)/g)].map(x=>x[1]==='GB'?'UK':x[1]),site=String(product.site||'').toUpperCase().replace(/^GB$/,'UK');if(site&&sites.some(x=>x!==site))return '';
 const found=segments.filter(s=>{const code=s.code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp('(^|[^A-Z0-9])'+code+'(?=$|[^A-Z0-9])').test(upper);});return found.length===1?found[0].id:'';
}
export function productionNext(plan,choices={}){
 if(!plan)return {action:'prepare',label:'准备分段任务'};
 for(const s of plan.segments){const v=selectedClip(s,choices);if(!v)return {action:'generate',segmentId:s.id,label:'生成并回传'+s.code};if(!v.reviewed)return {action:'review',segmentId:s.id,label:'预览并确认'+s.code};}
 return {action:'mix',label:'检查衔接并导出成片'};
}
export function refreshRecipeInputs(r,product,library){
 const changed=r.productRev!==product.rev||r.parts.some(p=>library.some(a=>a.id===p.asset.id&&a.rev!==p.asset.rev));if(!changed)return false;
 r.parts=r.parts.map(p=>{const asset=structuredClone(library.find(a=>a.id===p.asset.id)||p.asset);if(p.asset.canvasReferenceScope===matchProductKey(product))Object.assign(asset,{canvasReferenceScope:p.asset.canvasReferenceScope,referenceCategory:p.asset.referenceCategory,crossCategoryReference:p.asset.crossCategoryReference});return {...p,asset};});r.productRev=product.rev;r.productSnapshot=structuredClone(product);r.rev++;r.checks=[];if(r.returnedVideo)r.returnedVideo.reviewed=false;return true;
}
export function projectNext(s){
 if(!s.product?.asin&&!s.product?.ourPick?.asin&&!s.product?.sku)return {step:0,label:'选择要制作的商品',hint:'先确认商品和站点，再选择参考视频。'};
 const refs=[...s.sources||[],...s.referenceSources||[]],lib=categoryLibrary(s.library||[],s.product,refs,s.analysisRecords||{}),recipes=categoryRecipes(s.recipes||[],s.product,refs,s.analysisRecords||{}),r=recipes.find(x=>x.id===s.activeRecipe);
 if(r&&s.selection&&JSON.stringify([s.selection.hook,...s.selection.selling||[],s.selection.cta])!==JSON.stringify(r.parts.map(p=>p.asset.id)))return {step:3,label:'完成并整合当前画布',hint:'画布连线或顺序已改变，整合当前选择后再继续制作。'};
 if(r&&recipeConnectionIssues(r,s).length)return {step:3,label:'审阅参考与我方卖点连线',hint:'绿卡借鉴表达，蓝卡提供我方事实；逐对审阅后再整合。'};
 if(r?.assessment?.approved&&!referenceInputIssues(r,s.library,refs).length&&!assessmentIssues(r.assessment,adaptationContext(r,s.product),true).length){const next=productionNext(r.segmentPlan,r.mixSelection||{});return {step:5,label:next.label,hint:'继续当前商品的分段任务；编号和文件由系统管理。'};}
 if(r)return {step:4,label:'适配并审阅这套组合',hint:'商品和参考组合自动带入，返回后只核对文案、画面和问题。'};
 if(['H','S','C'].every(k=>lib.some(a=>a.kind===k&&a.confirmed&&a.origin!=='demo')))return {step:3,label:'挑选参考表达',hint:'只展示已校对的同类素材，组合后即可评估。'};
 const pending=(s.sources||[]).filter(x=>x.enabled!==false&&!s.analyses?.[x.id]?.segments?.length);
 if(pending.length)return {step:1,label:`继续反解剩余${pending.length}条参考`,hint:'每条视频独立回填，再一起校对入库。'};
 if((s.sources||[]).some(x=>x.enabled!==false&&s.analyses?.[x.id]?.segments?.length))return {step:2,label:'确认要使用的参考素材',hint:'先对照原片校对；没有收尾可以新增我方表达。'};
 if((s.sources||[]).some(x=>x.enabled!==false))return {step:1,label:'反解已选的参考视频',hint:'复制任务到即梦，返回内容可直接粘贴或导入文件。'};
 return {step:0,label:'选择参考视频',hint:'为当前商品选择同类参考。'};
}
