import {canvasLibrary,canvasProductKey} from './canvas-library.mjs?v=20261209-studio-1';
import {categoryLibrary} from './library-category.mjs?v=20261209-studio-1';
export const matchProductKey=canvasProductKey;
export function productSellingCards(product){
 return (product.facts||[]).filter(f=>f.text?.trim()).map(f=>({id:'FACT-'+f.id,kind:'S',origin:'own',rev:product.rev,title:f.text,text:f.text,visual:'',factId:f.id,verified:!!f.verified,confirmed:!!f.verified,createdForProduct:product,source:f.source||'当前商品资料'}));
}
export function matchReferences(state){return canvasLibrary(state).filter(a=>a.kind==='S'&&a.origin!=='own'&&a.origin!=='demo'&&a.confirmed);}
export function sellingConnections(state){return (state.sellingConnections||[]).filter(x=>x.productKey===matchProductKey(state.product));}
export function connectionIssues(link,product,library){
 const issues=[],ref=library.find(a=>a.id===link.referenceId),fact=product.facts?.find(f=>f.id===link.factId);
 if(link.productKey!==matchProductKey(product))issues.push('属于其他商品或站点');
 if(link.productRev!==product.rev)issues.push('商品资料已更新');
 if(!ref||ref.superseded||!ref.confirmed||ref.origin==='own'||ref.kind!=='S'||ref.rev!==link.referenceRev)issues.push('参考卖点已变化或未校对');
 if(!fact?.verified||!fact.text?.trim())issues.push('我方卖点尚无已核实依据');
 if(fact?.text!==link.factText)issues.push('我方卖点文字已变化');
 if(!link.reviewed)issues.push('尚未人工审阅连接');
 return issues;
}
export function connectSelling(state,referenceId,factId){
 const reference=matchReferences(state).find(a=>a.id===referenceId),fact=state.product.facts?.find(f=>f.id===factId);
 if(!reference)throw Error('请先选择已校对的同类参考卖点');
 if(!fact?.text?.trim())throw Error('当前商品没有这条卖点');
 if(!fact.verified)throw Error('先核对蓝色卡片的产品资料依据，再连接');
 state.sellingConnections||=[];
 let link=state.sellingConnections.find(x=>x.productKey===matchProductKey(state.product)&&x.referenceId===referenceId&&x.factId===factId);
 if(link&&!connectionIssues(link,state.product,state.library).filter(x=>x!=='尚未人工审阅连接').length)return link;
 const next={id:link?.id||'MATCH-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)),productKey:matchProductKey(state.product),productRev:state.product.rev,referenceId,referenceRev:reference.rev,factId,factText:fact.text,reviewed:false,adopted:link?.adopted??!sellingConnections(state).some(x=>x.referenceId===referenceId&&x.adopted!==false),reviewNote:link?.reviewNote||'',createdAt:new Date().toISOString()};
 if(link){delete link.analysis;Object.assign(link,next);}else{link=next;state.sellingConnections.push(link);}
 return link;
}
export function reviewConnection(state,id,reviewed){
 const link=sellingConnections(state).find(x=>x.id===id);if(!link)throw Error('没有找到当前商品的连接');
 const issues=connectionIssues({...link,reviewed:true},state.product,state.library);if(reviewed&&link.analysis?.decision==='不匹配'&&!link.reviewNote?.trim())throw Error('分析建议不匹配，请填写人工覆盖理由后再确认');if(reviewed&&issues.length)throw Error(issues[0]+'，请重新连接并核对');
 link.reviewed=reviewed;link.reviewedAt=reviewed?new Date().toISOString():null;return link;
}
export function recipeConnectionIssues(recipe,state){
 const refs=recipe.parts.filter(p=>p.asset.kind==='S'&&p.asset.origin!=='own').map(p=>p.asset.id),issues=[];
 for(const id of refs){const links=(recipe.sellingConnections||[]).filter(x=>x.referenceId===id);if(!links.length)issues.push(id+'请先连接我方蓝色卖点卡并人工审阅');for(const link of links){for(const issue of connectionIssues(link,state.product,state.library))issues.push(id+'：'+issue);const live=(state.sellingConnections||[]).find(x=>x.id===link.id);if(!live||JSON.stringify(live)!==JSON.stringify(link))issues.push(id+'画布连接已修改，请重新整合');}}
 return [...new Set(issues)];
}
export function captureRecipeConnections(recipe,state){
 const ids=new Set(recipe.parts.filter(p=>p.asset.kind==='S').map(p=>p.asset.id));
 const links=sellingConnections(state).filter(x=>ids.has(x.referenceId)&&x.adopted!==false);
 const changed=recipe.matchingPolicy!==1||JSON.stringify(recipe.sellingConnections||[])!==JSON.stringify(links);
 recipe.matchingPolicy=1;recipe.sellingConnections=structuredClone(links);return changed;
}
