import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecipe,recipeIssues,buildScript} from '../demo/domain.mjs';
const product={rev:1,name:'商品',facts:[{id:'P',text:'事实',verified:true}]};
const assets=['H','S','C'].map((kind,i)=>({id:kind+'1',kind,rev:1,start:0,end:[4,20,6][i],title:'参考',origin:'own',confirmed:true,adapted:true,adaptedText:'我方文案',adaptedVisual:'我方画面',factId:'P'}));
test('new combinations retain reference lengths instead of compressing to 15 seconds',()=>{
 const r=createRecipe({hook:'H1',selling:['S1'],cta:'C1'},assets,product);
 assert.deepEqual(r.parts.map(p=>p.duration),[4,20,6]);assert.equal(buildScript(r,product).shots.at(-1).end,30);
});
test('arbitrary valid durations flow into scripts while invalid durations remain blocked',()=>{
 const r=createRecipe({hook:'H1',selling:['S1'],cta:'C1'},assets,product);
 for(const seconds of [8,24,90,720]){r.parts[1].duration=seconds;assert.deepEqual(recipeIssues(r,assets,product,[]),[]);assert.ok(buildScript(r,product).prompt.startsWith(`生成${seconds+10}秒、`));}
 r.parts[1].duration=NaN;assert.ok(recipeIssues(r,assets,product,[]).length);
});
