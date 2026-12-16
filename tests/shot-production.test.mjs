import test from 'node:test';
import assert from 'node:assert/strict';
import {newCreation,creationContext,readScriptReturn,approveCreation} from '../demo/generation-package.mjs';
import {canvasPlanPayload,canvasProduction,tasksForPlan,segmentImages,generationSettings} from '../demo/shot-production.mjs';
function ready(){const state={product:{asin:'TEST-NATIVE',market:'UK',rev:1,name:'测试商品',facts:[{id:'P1',text:'人工核实的测试事实',verified:true}],images:['/test-image.png']},library:[]};state.canvasCreation={...newCreation(state.product),factIds:['P1'],imageIds:['IMG01']};const context=creationContext(state);readScriptReturn(state,JSON.stringify({requestId:context.requestId,productKey:context.productKey,shots:['H','S','C'].map(kind=>({id:kind,kind,title:kind,duration:4,factIds:kind==='S'?['P1']:[],imageIds:['IMG01'],visual:'测试镜头具体画面',text:'',blockers:[]}))}));approveCreation(state);return state;}
test('reviewed canvas becomes a stable immutable plan without model scores or new approval',()=>{const state=ready();const a=canvasPlanPayload(state),b=canvasPlanPayload(state);assert.deepEqual(a,b);assert.equal(a.rows.length,3);assert.ok(a.rows.every(r=>r.reviewed));assert.equal(a.context.productKey,'["TEST-NATIVE","UK"]');assert.deepEqual(a.context.parts[1].imageIds,['IMG01']);assert.equal(a.approvedAt,state.canvasCreation.approvedAt);assert.ok(!a.rows[0].prompt.includes('仅在确认当前账号免费和模型支持时手动提交'));});
test('editing a reviewed shot invalidates generation and retains the old plan',()=>{const state=ready(),payload=canvasPlanPayload(state);state.canvasCreation.production={fingerprint:payload.context.canvasReview,plan:{id:'old',segments:[]}};assert.ok(canvasProduction(state).valid);state.canvasCreation.shots[0].visual='新镜头';assert.ok(!canvasProduction(state).valid);assert.equal(canvasProduction(state).plan.id,'old');assert.throws(()=>canvasPlanPayload(state),/审阅/);});
test('task results cannot cross plans and generation is locked to segment prompt and duration',()=>{const segment={id:'shot1',assetId:'S',prompt:'审核指令',duration:4,code:'S001',title:'卖点'},plan={context:{product:{name:'产品',images:['/one.png','/two.png']},parts:[{assetId:'S',imageIds:['IMG02']}]},segments:[segment]};assert.deepEqual(tasksForPlan([{id:'a',settings:{segmentId:'shot1'}},{id:'b',settings:{segmentId:'other'}}],plan).map(t=>t.id),['a']);assert.deepEqual(segmentImages(plan,segment),[{id:'IMG02',url:'/two.png'}]);const settings=generationSettings(plan,segment,{prompt:'注入',duration:99,segmentId:'other'},['media']);assert.equal(settings.prompt,'审核指令');assert.equal(settings.duration,4);assert.equal(settings.segmentId,'shot1');});
test('sparse selected image IDs keep original product image identity',()=>{const state=ready();state.product.images.unshift('/unused-image.png');state.canvasCreation.imageIds=['IMG02'];state.canvasCreation.shots.forEach(s=>s.imageIds=['IMG02']);state.canvasCreation.scriptRequestId=creationContext(state).requestId;approveCreation(state);const payload=canvasPlanPayload(state);const plan={context:payload.context,segments:payload.rows};assert.deepEqual(segmentImages(plan,plan.segments[0]).map(i=>i.id),['IMG02']);assert.equal(segmentImages(plan,plan.segments[0])[0].url,'/test-image.png');});

test('B total limits and long selling point preserve voiceover and style',()=>{
 const s=ready(),c=s.canvasCreation;
 c.styleBrief='柔和侧光';c.scriptRequestId=creationContext(s).requestId;
 c.shots[1].text='Meet our product. A closer look at the details.';
 for(const total of [14,15,30,45,60,61]){
  c.shots[1].duration=total-8;
  if(total===14||total===61){assert.throws(()=>approveCreation(s),/15至60/);continue;}
  approveCreation(s);
  const {rows}=canvasPlanPayload(s);
  assert.equal(rows.reduce((n,r)=>n+r.duration,0),total);
  assert.ok(rows.every(r=>r.duration<=15&&r.prompt.includes(c.styleBrief)));
  assert.equal(rows.map(r=>r.text).join(''),c.shots[1].text);
 }
});

test('changing the selected SKU hides another product’s production tasks',()=>{
 const state=ready(),plan=canvasPlanPayload(state);
 state.canvasCreation.production={fingerprint:plan.context.canvasReview,plan};
 state.product.asin='OTHER';
 assert.equal(canvasProduction(state),null);
 assert.ok(state.canvasCreation.production);
});
