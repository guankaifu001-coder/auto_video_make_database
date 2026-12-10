import test from 'node:test';import assert from 'node:assert/strict';
import {adaptationContext,adaptationPrompt,parseAssessment,assessmentIssues} from '../demo/segment-flow.mjs';
import {connectSelling,reviewConnection,captureRecipeConnections,recipeConnectionIssues} from '../demo/selling-match.mjs';
import {renderComposerBoard} from '../demo/composer-board.mjs';
test('reviewed canvas links flow into the model request and a different fact cannot pass approval',()=>{
 const p={asin:'A',market:'UK',name:'猫砂盆',rev:1,facts:[{id:'P1',text:'我方90L',verified:true},{id:'P2',text:'其他事实',verified:true}]};
 const a={id:'S1',kind:'S',origin:'reverse',categoryKey:'litter-box',confirmed:true,rev:1,title:'参考65L',text:'参考65L'};
 const s={product:p,library:[a]},r={id:'R',rev:1,parts:[{asset:a,duration:9}]};const link=connectSelling(s,'S1','P1');link.reviewNote='仅借鉴展示方式，参数用我方90L';reviewConnection(s,link.id,true);captureRecipeConnections(r,s);
 const c=adaptationContext(r,p);assert.deepEqual(c.parts[0].matchedFactIds,['P1']);assert.ok(adaptationPrompt(c).includes(link.reviewNote));
 const raw={requestId:c.requestId,productKey:c.productKey,productRev:1,rows:[{assetId:'S1',title:'我方镜头',text:'我方90L',visual:'展示我方产品',factIds:['P2'],scores:Object.fromEntries([['facts',40],['execution',25],['materials',20],['logic',15]].map(([k,v])=>[k,{value:v,reason:'资料'}])),blockers:[],risks:[]}]};
 const result=parseAssessment(JSON.stringify(raw),c);assert.ok(assessmentIssues(result,c).some(x=>x.includes('人工连线不一致')));
 link.reviewed=false;assert.ok(recipeConnectionIssues(r,s).some(x=>x.includes('连接已修改')));
});
test('reference and own product cards have distinct source classes, concise knowledge and optional full detail',()=>{
 const reference={id:'S1',kind:'S',origin:'reverse',confirmed:true,rev:1,title:'参考展示方式',text:'参考内容',evidence:'可见操作'};
 const state={product:{asin:'A',name:'猫砂盆',rev:1,facts:[{id:'P1',text:'我方产品事实',verified:true}]},library:[reference],selection:{selling:[]}};
 const html=renderComposerBoard({state,active:()=>null},state.library);
 for(const text of ['is-reference-b','is-own-b','data-selling-output="S1"','data-selling-input="P1"','画面展示','我方产品事实','匹配与确认'])assert.ok(html.includes(text),text);
});
