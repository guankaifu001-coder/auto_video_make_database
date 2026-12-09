import test from 'node:test';
import assert from 'node:assert/strict';
import {buildScript,createRecipe,recipeIssues,migrateAdaptationPolicy,adaptationProductKey} from '../demo/domain.mjs';
const product={name:'Cat toilet',asin:'CAT-ASIN',market:'UK',rev:2,facts:[{id:'P01',text:'auto cleaning',verified:true}]};
const assets=['H','S','C'].map((kind,i)=>({id:kind+i,kind,rev:1,origin:'own',confirmed:true,adapted:false,title:'Reference '+i,text:'无法确认',visual:'COMPETITOR RAW ACTION',adaptedText:'OLD SOFA COPY',adaptedVisual:'OLD SOFA VISUAL',factId:kind==='S'?'P01':''}));
const recipe=lib=>createRecipe({hook:'H0',selling:['S1'],cta:'C2'},lib,product);
test('unadapted source and old adaptation text cannot leak into generated shots',()=>{
 const script=buildScript(recipe(assets),product);assert.ok(!script.prompt.includes('COMPETITOR'));assert.ok(!script.prompt.includes('OLD SOFA'));assert.ok(!script.prompt.startsWith('生成'));assert.equal(script.status,'needs_adaptation');assert.ok(script.shots.every(s=>!s.text&&!s.visual));
});
test('legacy adaptation is invalidated without deleting work and old scripts cannot pass',()=>{
 const library=assets.map(a=>({...a,adapted:true})),r=recipe(library);r.integrated={prompt:'OLD SOFA',shots:[]};r.checks=[1];const state={library,recipes:[r]};migrateAdaptationPolicy(state);assert.ok(library.every(a=>!a.adapted));assert.equal(library[0].adaptedText,'OLD SOFA COPY');assert.deepEqual(r.checks,[]);assert.ok(recipeIssues(r,library,product,[]).some(i=>i.includes('旧版')));const rev=library[0].rev;migrateAdaptationPolicy(state);assert.equal(library[0].rev,rev);
});
test('adaptation scope must match current ASIN and site',()=>{
 const library=assets.map(a=>({...a,adapted:true,adaptedText:'Our copy',adaptedVisual:'Our shot',adaptationProductKey:adaptationProductKey(product)}));
 assert.equal(buildScript(recipe(library),product).status,'adapted_draft');library[0].adaptationProductKey='OTHER-ASIN';assert.ok(recipeIssues(recipe(library),library,product,[]).some(i=>i.includes('产品')));assert.equal(buildScript(recipe(library),product).status,'needs_adaptation');
});
