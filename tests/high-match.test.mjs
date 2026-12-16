import test from 'node:test';
import assert from 'node:assert/strict';
import {rankFacts,recommendMatches,HIGH_SCORE} from '../demo/reference-match.mjs';
import {autoDraft,scorePlan} from '../demo/reference-suggestions.mjs';
import {confirmedPlan} from '../demo/storyboard.mjs';
import {imagePrompt,photoTask} from '../demo/grok-photo-picker.mjs';

const facts=[{id:'P02',text:'可配置为 L 角、直形或单独的凳子。'},{id:'P03',text:'雪尼尔面料，柔软。'},{id:'P04',text:'每个模块均填充有高弹性泡沫。'},{id:'SPEC8',text:'颜色：米色'}];
const ref=(id,title,other={})=>({id,title,kind:'S',sourceId:'src',start:1,end:2,...other});
const clip1=ref('S02','挪动脚凳模块演示');
const clip2=ref('S03','挪动后的布局成果展示');
const viaBank=ref('BANK-X','面料细节',{sourceId:'alt'});
const state={product:{facts,images:['a.jpg']},canvasCreation:{factIds:['P02','P03'],imageIds:['IMG01']}};
const index={current:new Set(['src']),category:'sofa',scopes:{
 current:[clip1,clip2].map(ref=>({ref,type:{id:'sofa'}})),
 all:[{ref:viaBank},{ref:ref('junk','面料展示'),needsReview:true},{ref:ref('gone','面料展示',{superseded:true})}]}};
test('one fact may support a demonstration and its outcome, in story order',()=>{
 const result=recommendMatches(facts,[clip1,clip2]);
 assert.deepEqual(result.map(x=>[x.referenceId,x.factId]),[['S02','P02'],['S03','P02']]);
 assert.ok(result.every(m=>m.score>=HIGH_SCORE));
});
test('fill only missing selected facts from the same category without auto verification',()=>{
 const result=autoDraft(state,{rows:[]},index,[clip1,clip2]);
 assert.deepEqual(result.rows.map(r=>r.referenceId),['S02','S03','BANK-X']);
 assert.deepEqual(result.imports,[viaBank]);
 assert.equal(result.proposal.matches.filter(x=>x.supplement).length,1);
 const draft={...result,confirmed:[],verified:[]};
 assert.deepEqual(confirmedPlan(draft).verified,['P02','P03']);
 assert.deepEqual(draft.verified,[]);
 assert.equal(facts[0].verified,undefined);
 assert.equal(viaBank.confirmed,undefined);
 const blocked=structuredClone(index);blocked.scopes.all[0].needsReview=true;
 assert.deepEqual(autoDraft(state,{rows:[]},blocked,[clip1,clip2]).missing,['P03']);
});
test('a shared secondary term never proves a mechanism, a pocket or a promotion',()=>{
 const weak=[ref('x','沙发变床演示',{sellingPoint:'尺寸'}),ref('y','扶手侧袋收纳演示'),ref('z','价格惊喜',{sellingPoint:'模块布局'})];
 assert.deepEqual(recommendMatches([...facts,{id:'S',text:'扶手尺寸 50cm'}],weak),[]);
});
test('Codex scores survive ranking and manual unchecking without mutating the story',()=>{
 const outline=[clip1,clip2].map(a=>({referenceId:a.id,factIds:['P02']}));
 const draft={rows:outline,proposal:{method:'Codex 匹配',matches:[{factId:'P02',referenceId:'S02',score:97},{factId:'P02',referenceId:'S03',score:99}]}};
 const ranked=scorePlan(state,draft,[clip1,clip2]);
 assert.deepEqual(ranked.map(x=>x.score),[99,97]);
 assert.equal(outline[0].referenceId,'S02');
 outline[0].factIds=[];
 const groups=rankFacts(facts,outline[0],ranked);
 assert.equal(groups.visible[0].selected,false);
 assert.equal(groups.visible[0].match.score,97);
 assert.equal(groups.other.length,3);
});
test('photo review rewrites composition and never imports another fact or old image number',()=>{
 const source={productKey:'["A","DE"]',facts,style:'柔光'};
 const take={sourceId:'SH01',id:'G01',duration:7,text:'Test'};
 const request=photoTask(source,[take],[{id:'SH01',title:'模块',factIds:['P02'],visual:'IMG01 中景'}],[{options:['IMG06']}],[]);
 assert.ok(!request.takes[0].facts.includes('雪尼尔')&&!request.takes[0].intent.includes('IMG01'));
 const next=imagePrompt(take,{first:'IMG06',visual:'从右侧局部平移至桌面'},source,false);
 assert.match(next,/IMG06/);assert.match(next,/从右侧局部平移/);assert.doesNotMatch(next,/IMG01/);
});