import test from 'node:test';import assert from 'node:assert/strict';
import {renderAssessment,renderProduction} from '../demo/production-views.mjs';
import {adaptationContext,parseAssessment} from '../demo/segment-flow.mjs';
const product={name:'化妆台',asin:'A',market:'UK',rev:1,facts:[{id:'P',text:'商品资料内容',verified:true}],images:[]};
const recipe={id:'R',name:'参考方案',rev:1,productRev:1,parts:['H','S','C'].map((kind,i)=>({duration:[3,9,3][i],asset:{id:kind+i,kind,rev:1,categoryKey:'vanity',confirmed:true,origin:'own',title:'参考标题',text:'原文',visual:'参考画面'}}))};
const c={state:{product,library:recipe.parts.map(p=>p.asset),recipes:[recipe],sources:[]},active:()=>recipe};
test('normal review does not require typed IDs or expose technical registration as a separate approval step',()=>{
 const context=adaptationContext(recipe,product);const data={requestId:context.requestId,productKey:context.productKey,productRev:1,rows:context.parts.map(p=>({assetId:p.assetId,title:'我方镜头',text:'文案',visual:'我方画面',factIds:p.kind==='S'?['P']:[],scores:{facts:{value:35,reason:'资料'},execution:{value:22,reason:'动作'},materials:{value:10,reason:'图片'},logic:{value:13,reason:'衔接'}},blockers:[],risks:[]}))};recipe.assessment=parseAssessment(JSON.stringify(data),context);
 const html=renderAssessment(c);assert.ok(!html.includes('data-prod-field="factIds"'));assert.ok(html.includes('data-prod-fact'));assert.ok(html.includes('确认剧本，开始分段制作'));assert.ok(html.includes('重新评估 / 导入其他结果'));assert.ok(!html.includes('data-prod="register"'));
 const production=renderProduction(c);assert.ok(!production.includes('登记审核剧本 / 创建片段编号'));assert.ok(production.includes('准备本方案的片段'));
});
