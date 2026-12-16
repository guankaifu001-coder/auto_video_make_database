import test from 'node:test';
import assert from 'node:assert/strict';
import {editPlan,commitPlan,scriptStatus,planIssues,takeResult,clipRows,srt} from '../demo/storyboard.mjs';
import {applyFactSelection} from '../demo/storyboard-facts.mjs';
import {readingWarnings,distributeSpeech,partitionSpeech} from '../demo/speech-timing.mjs';
import {newCreation,creationContext,approveCreation,packageIssues} from '../demo/generation-package.mjs';
import {confirmMatching} from '../demo/creation-matching.mjs';
import {applySequence,compileAgentFlow} from '../demo/content-flow.mjs';
import {shotChecks} from '../demo/shot-checks.mjs';
import {scriptDocument} from '../demo/auto-reference-flow.mjs';

function sample(){
 const product={asin:'SKU1',market:'UK',rev:3,name:'Cat box',facts:[{id:'P1',text:'90L 空间、8.5L 集便抽屉',verified:true},{id:'P2',text:'ABS 塑料',verified:true}],images:['one.png','two.png']};
 const c=newCreation(product);
 const s={product,canvasCreation:c,library:['H','S1','S2','C'].map((id,i)=>({id,origin:'reverse',confirmed:true,kind:id[0],title:id,categoryKey:'litter-box',text:'80L competitor',start:i,end:i+1,sourceId:'A'})),sources:[{id:'A'}]};
 c.imageIds=['IMG01'];c.segmentMatches=s.library.map(a=>({referenceId:a.id,factIds:a.kind==='S'?['P'+a.id[1]]:[],imageIds:['IMG01'],note:''}));
 applySequence(s);
 return s;
}
test('atomic plan edit preserves order and no claim is resurrected',()=>{
 const s=sample(),d=editPlan(s);
 d.targetDuration=45;
 [d.rows[1],d.rows[2]]=[d.rows[2],d.rows[1]];
 d.rows[1].factIds=['P1'];d.rows[2].imageIds=['IMG02'];
 applyFactSelection(d,s.product.facts[0],'8.5L 集便抽屉');
 commitPlan(s,d);
 const plan=compileAgentFlow(s);
 assert.deepEqual(plan.referenceIds,['H','S2','S1','C']);assert.deepEqual(plan.factIds,['P1']);
 const {context}=confirmMatching(s);
 assert.equal(context.product.facts[0].text,'8.5L 集便抽屉');
 assert.equal(context.product.images.length,2);
 assert.equal(context.targetDuration,45);
 assert.equal(context.visualMode,'still');
 assert.equal(s.product.facts[0].text,'90L 空间、8.5L 集便抽屉');
 assert.doesNotMatch(scriptDocument(s),/90L/);
 s.product.facts[0].text='4L 新规格';
 assert.equal(creationContext(s).product.facts[0].verified,false);
 assert.ok(planIssues(s,editPlan(s)).some(x=>x.includes('摘选已失效')));
});
test('invalid changes never damage user graph, approvals or SKU',()=>{
 const s=sample(),before=structuredClone(s);
 for(const duration of [14,29,51,61,15.9,'invalid']){
  const d=editPlan(s);d.targetDuration=duration;
  assert.throws(()=>commitPlan(s,d),/30–50/);assert.deepEqual(s,before);
 }
 const d=editPlan(s);d.rows[2].factIds=[];d.confirmed=[];d.rows[0].imageIds=[];
 assert.ok(planIssues(s,d).length>=6);assert.throws(()=>commitPlan(s,d));assert.deepEqual(s,before);
});
test('unmodified graph retains independent input branches when just changing style',()=>{
 const s=sample(),g=s.canvasCreation.flowGraph;
 g.inputLinks.push({from:'ref:H',to:'match'});
 const saved=structuredClone(g);
 const d=editPlan(s);d.styleBrief='生活化细节';
 commitPlan(s,d);assert.deepEqual(s.canvasCreation.flowGraph,saved);
});
test('a candidate can be applied once and expires when its inputs change',()=>{
 const s=sample(),c=s.canvasCreation;
 commitPlan(s,editPlan(s));const {context}=confirmMatching(s);
 const {productKey,requestId}=context;
 const shots=context.segmentMatches.map((r,i)=>({...r,id:'shot'+i,kind:r.referenceId[0],title:'镜头',duration:5,referenceIds:[r.referenceId],blockers:[],emotion:'好奇',visual:'场景：家；主体：商品；动作：静止；构图：居中；光线：侧光；运镜：平移',text:'Hello'}));
 c.rewriteJob={id:'job',status:'done',requestId};c.rewriteResult={jobId:'job',raw:JSON.stringify({productKey,requestId,shots}),requestId};
 assert.equal(scriptStatus(s).pending,true);
 takeResult(s);assert.throws(()=>takeResult(s));approveCreation(s);
 assert.equal(scriptStatus(s).approved,true);
 c.shots[1].text='A 12L product';
 assert.equal(scriptStatus(s).approved,false);assert.ok(packageIssues(s).some(x=>x.includes('超出')));
 c.goal='改变风格';assert.equal(scriptStatus(s).stale,true);
});
test('manual claims and unsupported movements are checked after editing',()=>{
 const ctx={product:{facts:[{id:'P1',text:'8.5L 集便抽屉'}]},visualMode:'still'};
 const shot={factIds:['P1'],text:'8,5 litres',visual:'无抽屉拉出'};
 assert.deepEqual(shotChecks([shot],ctx),[]);
 assert.equal(shotChecks([{...shot,text:'90L',visual:'抽屉沿水平方向匀速拉出'}],ctx).length,2);
 assert.equal(shotChecks([{...shot,text:'Slide it out.'}],ctx).length,1);
});
test('retiming, splitting and captions preserve speech and end time',()=>{
 const shots=['Short intro.', 'Look at this. See how the product fits your home. That is a good idea.'.repeat(4),'Fin.'].map((text,i)=>({id:'s'+i,kind:'HSC'[i],text,duration:5,visual:'move',title:'test'}));
 assert.ok(readingWarnings(shots,'en-GB').length);
 for(const t of [15,30,45,60]){
  const times=distributeSpeech(shots,t,'en-GB');
  const updated=shots.map((r,i)=>({...r,duration:times[i]})),parts=clipRows(updated);
  assert.equal(parts.at(-1).end,t);
  assert.equal(parts.map(p=>p.text).join(''),shots.map(r=>r.text).join(''));
  assert.ok(parts.every(p=>p.duration<=15&&p.duration>0));
  assert.ok(srt(updated).includes(t===60?'00:01:00,000':'00:00:'+t+',000'));
 }
 for(const str of ['短句。全片统一。','Ein schön helles Wohnzimmer.',"It's easy. Try this!",'','Hola.'])assert.equal(partitionSpeech(str,4).join(''),str);
});

import {prepareScriptHandoff,importScriptHandoff} from '../demo/script-handoff.mjs';
import {productionFiles,shotLinks} from '../demo/production-files.mjs';

test('manual exchange is bound to the edited product, references and precise duration',async()=>{
 const s=sample(),d=editPlan(s);d.targetDuration=40;
 s.sources[0].url='https://example.com/clip.mp4';
 commitPlan(s,d);
 const task=prepareScriptHandoff(s);
 const response=JSON.parse(task.split('\n\n').at(-1));
 const shots=response.shots;
 for(const r of shots)Object.assign(r,{duration:10,title:'镜头',emotion:'好奇',visual:'场景：家；主体：商品；动作：静止；构图：居中；光线：侧光；运镜：平移',text:'Hello'});
 const apply=()=>importScriptHandoff(s,JSON.stringify(response));
 assert.throws(()=>importScriptHandoff(s,JSON.stringify({...response,productKey:'OTHER'})),/商品/);
 shots.reverse();assert.throws(apply);shots.reverse();
 shots[0].duration=11;assert.throws(apply,/41/);shots[0].duration=10;
 assert.deepEqual(s.canvasCreation.shots,[]);
 apply();approveCreation(s);prepareScriptHandoff(s);
 assert.equal(scriptStatus(s).approved,true);
 const links=shotLinks(s);assert.equal(links[3].end,40);
 assert.equal(links[2].refs[0].url,s.sources[0].url);
 const files=new Map();
 const {createGenerationManifest}=await import('../demo/generation-package.mjs');
 const pack=createGenerationManifest(s);
 await productionFiles(s,pack,(k,v)=>files.set(k,v),false);
 assert.equal(pack.referenceVideos.length,1);
 assert.match(files.get('subtitles.srt'),/00:00:20,000/);
 assert.match(files.get('script.txt'),/视频提示词/);
 assert.ok(files.has('clips/04.txt'));
 s.canvasCreation.goal='changed';assert.throws(apply);
});
