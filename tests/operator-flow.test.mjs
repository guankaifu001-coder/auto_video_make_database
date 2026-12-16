import test from 'node:test';import assert from 'node:assert/strict';
import {matchReturnedFile,productionNext,refreshRecipeInputs,projectNext,clipTrimIssue} from '../demo/operator-flow.mjs';
const segments=[{id:'h',code:'H001',kind:'H',versions:[]},{id:'s',code:'S001',kind:'S',versions:[]},{id:'c',code:'C001',kind:'C',versions:[]}];
test('file association uses explicit unique code, never list order or ambiguous names',()=>{
 assert.equal(matchReturnedFile('ASIN_UK_H001_v02.mp4',segments),'h');assert.equal(matchReturnedFile('s001.mp4',segments),'s');assert.equal(matchReturnedFile('video.mp4',segments),'');assert.equal(matchReturnedFile('H001_S001.mp4',segments),'');assert.equal(matchReturnedFile('H0010.mp4',segments),'');assert.equal(matchReturnedFile('B0AAAAAAAA_UK_H001.mp4',segments,{asin:'B0BBBBBBBB',site:'UK'}),'');assert.equal(matchReturnedFile('B0BBBBBBBB_DE_H001.mp4',segments,{asin:'B0BBBBBBBB',site:'UK'}),'');
});
test('production focuses missing and unreviewed clips before final mix',()=>{
 const plan={segments:structuredClone(segments)};assert.equal(productionNext(plan,{}).segmentId,'h');plan.segments[0].versions=[{id:'v',reviewed:false}];assert.equal(productionNext(plan,{}).action,'review');plan.segments[0].versions[0].reviewed=true;assert.equal(productionNext(plan,{}).segmentId,'s');
 plan.segments.forEach(s=>s.versions=[{id:s.id,reviewed:true}]);assert.equal(productionNext(plan,{}).action,'mix');
});
test('one click refreshes current product and source snapshots, preserves existing assessed work',()=>{
 const r={rev:1,productRev:1,productSnapshot:{rev:1,name:'Old'},parts:[{duration:3,asset:{id:'H',rev:1}}],assessment:{raw:'keep me'},checks:[1]},p={rev:2,name:'New'},lib=[{id:'H',rev:2,title:'Changed'}];
 assert.equal(refreshRecipeInputs(r,p,lib),true);assert.equal(r.productRev,2);assert.equal(r.parts[0].asset.rev,2);assert.equal(r.assessment.raw,'keep me');assert.deepEqual(r.checks,[]);assert.equal(refreshRecipeInputs(r,p,lib),false);
});
test('resume guide uses actual work state, not last visited page',()=>{
 assert.equal(projectNext({product:{name:'请先选择我方商品'},library:[],recipes:[],sources:[]}).step,0);
 const s={product:{name:'化妆台',asin:'A'},sources:[{id:'v',enabled:true}],analyses:{v:{segments:[]}},library:[],recipes:[]};assert.equal(projectNext(s).step,1);
});

test('short returned clips are detected before review and cannot appear ready for final mix',()=>{
 const seg={id:'S',code:'S001',duration:5,versions:[{id:'V',reviewed:true,metadata:{duration:3}}]};
 assert.match(clipTrimIssue(seg,seg.versions[0]),/需要5秒/);
 assert.equal(productionNext({segments:[seg]},{}).action,'generate');
 seg.versions[0].metadata.duration=7;assert.equal(clipTrimIssue(seg,seg.versions[0],2),'');
 assert.match(clipTrimIssue(seg,seg.versions[0],3),/调整裁剪/);
});
test('reviewed B-only references can advance to own product planning without invented hook or CTA',()=>{
 const s={product:{asin:'A',market:'UK',name:'猫砂盆'},sources:[{id:'V',enabled:true}],analyses:{V:{segments:[{}]}},library:[{id:'B',kind:'S',categoryKey:'litter-box',origin:'manual',confirmed:true}],recipes:[]};
 assert.equal(projectNext(s).step,3);
 s.sources.push({id:'pending',enabled:true});assert.equal(projectNext(s).step,1);
});
