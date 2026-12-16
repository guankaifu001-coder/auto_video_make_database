import test from 'node:test';
import assert from 'node:assert/strict';
import {matchInput,matchPrompt,readMatch,applyMatch,checkReverse} from '../demo/grok-director.mjs';
import {imagineTakes} from '../demo/grok-takes.mjs';
import {installMemberVideo,productionSource,webShots} from '../demo/grok-web.mjs';

test('membership hands off only the active reviewed shot and preserves its timing',async()=>{
 const images=['IMG01','IMG02'].map(id=>({id,url:'/test/'+id}));
 const parts=images.map(i=>({assetId:i.id,imageIds:[i.id]}));
 const segments=parts.map((p,i)=>({id:'S'+i,assetId:p.assetId,code:'S0'+i,kind:'S',title:'test',visual:'move',factIds:['A'],duration:7+i,text:'Original line',prompt:'语言：de-DE'}));
 const scope={owner:{},valid:true,plan:{productKey:'["SAMPLE","DE"]',context:{parts,referenceImages:images,product:{name:'test',verifiedFacts:[{id:'A',text:'65L'}]}},segments}};
 let selected;
 const gx=installMemberVideo({web:{open:(_,value)=>selected=value},render(){},save(){}});
 assert.equal(gx.service(scope,segments[0]),'grok');
 await gx.act('gx-shot','',scope,segments[1]);
 assert.deepEqual(selected.images,[images[1]]);
 assert.deepEqual(webShots(selected,8).map(s=>s.duration),[8]);
 assert.equal(selected.language,'de-DE');
 assert.equal(selected.lockedTiming,true);
 assert.equal(selected.productKey,scope.plan.productKey);
 assert.throws(()=>productionSource({...scope,valid:false},segments[0]));
 assert.throws(()=>productionSource(scope,{id:'OLD'}));
 await gx.act('service','jimeng',scope,segments[0]);
 assert.equal(gx.service(scope,segments[0]),'jimeng');
 assert.equal(gx.service(scope,segments[1]),'grok');
});

const state={product:{asin:'SAMPLE',market:'DE',facts:[{id:'A',text:'65L'},{id:'B',text:'steel'},{id:'C',text:'untested'}]}};
const refs=[{id:'r1',kind:'S',title:'80L'},{id:'r2',kind:'S',title:'metal'}];
const draft={verified:['A','B'],rows:refs.map((r,i)=>({referenceId:r.id,factIds:[i?'A':'B'],imageIds:['IMG01'],note:'keep'}))};
const context=matchInput(state,draft,refs);
const reply={requestId:context.requestId,matches:refs.map((r,i)=>({referenceId:r.id,factIds:[i?'B':'A'],score:90,reason:'use own verified specs'}))};
test('Grok match only proposes selected, verified ids and does not mutate the source',()=>{
 const prompt=matchPrompt(context);
 assert.ok(prompt.includes('65L')&&!prompt.includes('untested'));
 const matches=readMatch(context,JSON.stringify(reply));
 const updated=applyMatch(draft,context,matches,[0,1]);
 assert.deepEqual(updated.map(r=>r.factIds),[['A'],['B']]);
 assert.equal(updated[0].note,'keep');
 assert.equal(draft.rows[0].factIds[0],'B');
 assert.throws(()=>applyMatch(draft,context,matches,[0]),/遗漏/);
});
test('reject changed SKU, invented facts, partial replies and reordered shots',()=>{
 const other=matchInput({product:{...state.product,market:'UK'}},draft,refs);
 assert.throws(()=>readMatch(other,JSON.stringify(reply)));
 for(const changes of [{factIds:['C']},{score:110},{referenceId:'r2'}]){
  const value=structuredClone(reply);
  Object.assign(value.matches[0],changes);
  assert.throws(()=>readMatch(context,JSON.stringify(value)));
 }
 assert.throws(()=>readMatch(context,JSON.stringify({...reply,matches:reply.matches.slice(1)})));
});
test('Grok frame return needs original id and cannot supply speech without transcript',()=>{
 const packet={videoId:'123456789001',duration:5.02};
 const body={videoId:packet.videoId,duration_seconds:packet.duration,segments:[{start:0,end:5.02,text_en:'',text_zh:''}]};
 assert.ok(checkReverse(packet,JSON.stringify(body),''));
 assert.throws(()=>checkReverse(packet,JSON.stringify({...body,videoId:'another'}),''));
 body.segments[0].text_en='imagined audio';
 assert.throws(()=>checkReverse(packet,JSON.stringify(body),''));
 body.segments[0].end=8;
 assert.throws(()=>checkReverse(packet,JSON.stringify(body),'transcript'));
});
test('Imagine per-take plan respects length, voice, first frame and timeline',()=>{
 const rows=[13,8,8,11].map((duration,i)=>({duration,id:String(i),kind:'S',text:'Use only this phrase.',visual:'Show the item',factIds:['A'],imageIds:['IMG01','IMG02'],firstImage:'IMG02'}));
 for(const limit of [6,10,15]){
  const takes=imagineTakes(state.product,rows,limit);
  assert.ok(takes.every(t=>t.duration<=limit&&t.first==='IMG02'&&!t.prompt.includes('steel')&&!t.prompt.includes('Use only')));
  assert.equal(takes.at(-1).start+takes.at(-1).duration,40);
  assert.equal(takes.map(t=>t.text).join(' ').replace(/\s+/g,' '),rows.map(r=>r.text).join(' '));
 }
 assert.ok(imagineTakes({...state.product,language:'de-DE'},rows,15,true)[0].prompt.includes('de-DE'));
});
