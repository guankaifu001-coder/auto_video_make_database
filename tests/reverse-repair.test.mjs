import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importReverseBatch,batchFromResults,migrateReverseReview} from '../demo/reverse-import.mjs';
import {productFromVersion} from '../demo/product-context.mjs';
import {pollReverseJob} from '../demo/reverse-client.mjs';
const makeState=()=>({sources:Array.from({length:6},(_,i)=>({id:`P${i}_V1`,url:`https://example.com/${i}.mp4`,rev:1,title:`product ${i}`,productId:`p${i}`,duration:10,enabled:true})),referenceSources:[{id:'V01',url:'https://example.com/old.mp4',rev:1}],analyses:{},library:[],recipes:[],analysisRecords:{},product:{name:'Our product'}});
const result=i=>({ok:true,videoId:`vid${i}`,sourceId:`P${i}_V1`,sourceRev:1,url:`https://example.com/${i}.mp4`,raw:'Actual original reply',analysis:{duration_seconds:10,segments:[{label:'B',start:0,end:10,text_zh:'Feature',text_en:'Original',visual:'Visible feature',audience:'Small homes'}],hooks:[],cta:{type:'无'}}});
test('all six results map by source identity, preserve product context and remain unconfirmed; repeated import is idempotent',()=>{
 const state=makeState(),batch=batchFromResults(Array.from({length:6},(_,i)=>result(i)));
 const first=importReverseBatch(state,batch);assert.equal(first.sourceIds.length,6);assert.equal(first.state.library.length,6);
 assert.ok(first.state.library.every(a=>!a.confirmed&&!a.adapted&&a.kind==='S'));
 assert.equal(first.state.referenceSources[0].rev,1);assert.equal(first.state.sources[4].productId,'p4');assert.equal(first.state.analyses.P4_V1.raw,'Actual original reply');
 assert.equal(first.state.library[0].audience,'Small homes');assert.equal(state.library.length,0);
 const again=importReverseBatch(first.state,batch);assert.equal(again.state.library.length,6);assert.equal(again.state.analyses.P0_V1.rev,first.state.analyses.P0_V1.rev);
});
test('stale sources and invalid labels/times fail before any mutation; absent A/C stays absent',()=>{
 const state=makeState();const stale=result(0);stale.sourceRev=99;
 assert.throws(()=>importReverseBatch(state,batchFromResults([stale])),/来源|版本/);assert.equal(state.library.length,0);
 const bad=result(0);bad.analysis.segments[0].label='UNKNOWN';assert.throws(()=>importReverseBatch(state,batchFromResults([bad])),/类型/);
 const time=result(0);time.analysis.segments[0].end=11;assert.throws(()=>importReverseBatch(state,batchFromResults([time])),/时长|时间/);
 const imported=importReverseBatch(state,batchFromResults([result(0)]));assert.deepEqual(imported.state.library.map(a=>a.kind),['S']);
});
test('unmatched imported video gets its own source instead of overwriting V01; unknown duration stays unknown',()=>{
 const state=makeState(),r=result(0);delete r.sourceId;delete r.sourceRev;r.url='https://example.com/new.mp4';r.videoId='newvideo';delete r.analysis.duration_seconds;
 const imported=importReverseBatch(state,batchFromResults([r]));assert.equal(imported.state.sources.length,7);assert.equal(imported.state.sources.at(-1).duration,null);assert.equal(imported.state.referenceSources[0].url,state.referenceSources[0].url);
});
test('product switch clears unrelated facts and mechanisms, while applying only the selected version',()=>{
 const p=productFromVersion({spu:{spu:'D1',title:'Desk'},version:{asin:'A1',site:'FR',title:'Desk',specs:{},bullets:[],images:[]},category:'化妆台'},{rev:4,size:'SOFA SIZE',bed:'SOFA BED',storage:'SOFA STORAGE',material:'SOFA FABRIC'});
 assert.equal(p.rev,5);for(const key of ['size','bed','storage','material'])assert.equal(p[key],'');assert.equal(p.ourPick.asin,'A1');
});
test('legacy reverse assets require one-time re-review without deleting user text',()=>{
 const s={library:[{origin:'reverse',confirmed:true,adaptedText:'Keep me',rev:1}],recipes:[{checks:[1]}]};migrateReverseReview(s);assert.equal(s.library[0].confirmed,false);assert.equal(s.library[0].adaptedText,'Keep me');assert.deepEqual(s.recipes[0].checks,[]);const rev=s.library[0].rev;migrateReverseReview(s);assert.equal(s.library[0].rev,rev);
});
test('network failure still reaches polling deadline',async()=>{
 let clock=0;await assert.rejects(pollReverseJob({jobId:'test',base:'http://localhost:3015',timeoutMs:10,now:()=>clock,delay:async()=>{clock+=4;},fetcher:async()=>{throw Error('offline');}}),/超时/);
});

test('numbered B labels are explicit selling points, preserve evidence, never infer a subtype from ordinal',()=>{
 const state=makeState(),r=result(0);r.analysis.segments=Array.from({length:5},(_,i)=>({label:'B'+(i+1),start:i,end:i+1,text_zh:'卖点',evidence:'可见证据',method:'特写',hook_type:'无'}));
 const out=importReverseBatch(state,batchFromResults([r]));assert.deepEqual(out.state.library.map(a=>a.kind),['S','S','S','S','S']);
 assert.equal(out.state.library[4].sourceLabel,'B5');assert.equal(out.state.library[1].tag,'待分类');assert.equal(out.state.library[0].evidence,'可见证据');assert.equal(out.state.library[0].method,'特写');
 assert.ok(out.state.library.every(a=>!a.confirmed&&!a.adapted));assert.equal(out.state.analyses.P0_V1.originalStructured.segments[4].label,'B5');
 for(const label of ['B0','B-1','BLAH','C2']){r.analysis.segments[0].label=label;assert.throws(()=>importReverseBatch(state,batchFromResults([r])),/第1段.*类型/);}
});

test('selling point display type is separate from hook type and reference identity stays reference',()=>{
 const r=result(0);r.analysis.product='Reference brand';r.analysis.category='Reference category';Object.assign(r.analysis.segments[0],{label:'B2',hook_type:'信任',display_type:'B3证据链'});
 const out=importReverseBatch(makeState(),batchFromResults([r]));assert.equal(out.state.library[0].tag,'B3证据链');assert.equal(out.state.analyses.P0_V1.product,'Reference brand');assert.equal(out.state.analyses.P0_V1.category,'Reference category');
});

test('real model category aliases normalize and editor never defaults unrecognized labels to first option',async()=>{
 const {renderAnalysis}=await import('../demo/views.mjs');const r=result(0);r.analysis.segments=[{label:'A',start:0,end:1,hook_type:'视觉',visual:'Opening'},{label:'B',start:1,end:2,display_type:'证据链',visual:'Proof'}];
 const imported=importReverseBatch(makeState(),batchFromResults([r]));assert.equal(imported.state.analyses.P0_V1.segments[0].tag,'视觉/感官钩子');assert.equal(imported.state.analyses.P0_V1.segments[1].tag,'B3证据链');
 imported.state.analyses.P0_V1.segments[1].tag='待分类';for(const src of imported.state.sources)imported.state.analyses[src.id]||={segments:[]};const html=renderAnalysis({state:imported.state,view:{video:'P0_V1'}});assert.ok(html.includes('<option selected>待分类</option>'));assert.ok(html.includes('<option selected>视觉/感官钩子</option>'));assert.ok(html.includes('片段1画面证据'));
});
