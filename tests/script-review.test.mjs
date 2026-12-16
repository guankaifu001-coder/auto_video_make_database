import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewDraft,matchingRetry,failureHint,repairAppliedDraft,clearResolvedTiming,fitDuration} from '../demo/script-review.mjs';

const context={requestId:'REQ',productKey:'sku',targetDuration:60,references:[{id:'S',visual:'布面下陷回弹（8.8s 可见），展示面料质感'}],product:{facts:[{id:'F',text:'采用灯芯绒面料',verified:true}]}};
const draft=()=>({requestId:'REQ',productKey:'sku',shots:[14,22,10].map((duration,i)=>({duration,referenceIds:[['H','S','C'][i]],factIds:['F'],blockers:[]}))});

test('retime a 46-second review draft with a transparent note and preserve raw content',()=>{
 const data=draft();
 data.shots[0].blockers.push('镜头总时长与目标60秒不一致，请在审稿时调整','请核实容量');
 const review=reviewDraft(context,JSON.stringify(data));
 assert.deepEqual(review.shots.map(r=>r.duration),[18,29,13]);
 assert.deepEqual(review.shots[0].blockers,['请核实容量']);
 assert.equal(data.shots[0].duration,14);
 assert.match(review.notes[0],/46 秒.*60 秒/);
 assert.throws(()=>reviewDraft({...context,productKey:'other'},JSON.stringify(data)));
});
test('a timing annotation alone can be reconciled but an unsupported quote stays flagged',()=>{
 const data=draft(),note='调整；模型引用未能在对应片段原文或画面中定位：布面下陷回弹，展示面料质感。请回看来源核对，不作为已验证引用。';
 data.replacements=[{action:'needs_confirmation',attribute:'material',evidence:'灯芯绒',referenceId:'S',factIds:['F'],note}];
 data.shots[1].blockers=['属性待确认：material；'+note];
 const check=ctx=>reviewDraft(ctx,JSON.stringify(data)).shots[1].blockers.length;
 assert.equal(check(context),0);
 assert.equal(check({...context,references:[{id:'S',visual:'布面下陷回弹（8.8s 可见），展示防火性能'}]}),1);
 data.replacements[0].evidence='皮革';assert.equal(check(context),1);
});
test('recovery only follows a direct retry chain for this product and request',()=>{
 const record={status:'needs_attention',id:'old',requestId:'REQ'};
 const next={kind:'product_rewrite',id:'new',idempotency:'rewrite-REQ-fp-old',payload:{context,providerFingerprint:'fp'},status:'done'};
 assert.equal(matchingRetry([next],record,context),next);
 assert.equal(matchingRetry([next],{...record,applied:true},context),null);
 assert.equal(matchingRetry([next],{...record,id:'other'},context),null);
 assert.equal(matchingRetry([next],record,{...context,productKey:'another'}),null);
 assert.equal(matchingRetry([next],record,{...context,requestId:'another'}),null);
 assert.doesNotMatch(failureHint('模型输出被截断'),/截断/);
});

function applied(){
 const data=draft();
 data.shots.forEach((r,i)=>Object.assign(r,{id:'SH'+i,kind:'HSC'[i],imageIds:['IMG1'],text:'original'}));
 data.shots[0].blockers.push('镜头总时长与目标60秒不一致，请在审稿时调整','核对面料');
 return {shots:data.shots,scriptOrigin:'product_attribute_agent',scriptRequestId:'REQ',productKey:'sku',
  rewriteJob:{applied:true,id:'job',status:'done',requestId:'REQ'},
  rewriteResult:{jobId:'job',requestId:'REQ',raw:JSON.stringify(data)}};
}
test('existing applied draft gets the same timing as a new import, once, preserving edits and previous version',()=>{
 const c=applied();
 c.shots[2].text='edited';
 assert.equal(repairAppliedDraft(c,context),true);
 assert.deepEqual(c.shots.map(r=>r.duration),[18,29,13]);
 assert.equal(c.shots[2].text,'edited');
 assert.deepEqual(c.shots[0].blockers,['核对面料']);
 assert.deepEqual(c.scriptHistory[0].shots.map(r=>r.duration),[14,22,10]);
 assert.equal(JSON.parse(c.rewriteResult.raw).shots[0].duration,14);
 assert.equal(repairAppliedDraft(c,context),false);
 assert.equal(c.scriptHistory.length,1);
 assert.ok(!c.approvedHash);
});
test('manually timed shots require an explicit adjustment and stale time warnings clear only when resolved',()=>{
 const c=applied();
 c.shots[0].duration=12;c.shots[1].duration=24;
 repairAppliedDraft(c,context);
 clearResolvedTiming(c.shots,60);
 assert.deepEqual(c.shots.map(r=>r.duration),[12,24,10]);
 assert.equal(c.shots[0].blockers.length,2);
 fitDuration(c.shots,60);
 assert.deepEqual(c.shots.map(r=>r.duration),[16,31,13]);
 assert.deepEqual(c.shots[0].blockers,['核对面料']);
});
test('do not migrate stale, approved, external, or incompatible drafts',()=>{
 for(const patch of [{approvedHash:'reviewed'},{productKey:'other'},{sequenceEdited:true},{scriptRequestId:'other'},{scriptOrigin:'external_handoff'}]){
  const c={...applied(),...patch},before=structuredClone(c);
  assert.equal(repairAppliedDraft(c,context),false);
  assert.deepEqual(c,before);
 }
 const c=applied();
 c.shots[1].factIds=['changed'];
 assert.equal(repairAppliedDraft(c,context),false);
 assert.throws(()=>fitDuration(c.shots,61));
});
