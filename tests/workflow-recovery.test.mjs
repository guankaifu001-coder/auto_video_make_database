import test from 'node:test';
import assert from 'node:assert/strict';
import {importReverseBatch} from '../demo/reverse-import.mjs';
import {categoryLibrary} from '../demo/library-category.mjs';
import {adaptationContext,parseAssessment} from '../demo/segment-flow.mjs';
import {projectNext,referenceInputIssues} from '../demo/operator-flow.mjs';
test('next action finishes pending reference videos before leaving the analysis step',()=>{
 const s={product:{name:'猫砂盆',asin:'A'},sources:[{id:'V1',enabled:true},{id:'V2',enabled:true},{id:'V3',enabled:false}],analyses:{V1:{segments:[{}]}},library:[],recipes:[]};
 assert.equal(projectNext(s).step,1);assert.match(projectNext(s).label,/1/);
 s.analyses.V2={segments:[{}]};assert.equal(projectNext(s).step,2);
});
test('live reference validation catches retired and changed assets rather than trusting recipe snapshots',()=>{
 const asset={id:'H',rev:1,confirmed:true,origin:'reverse',sourceId:'V',sourceRev:1};const r={parts:[{asset}]};
 assert.equal(referenceInputIssues(r,[asset],[{id:'V',rev:1}]).length,0);
 assert.ok(referenceInputIssues(r,[{...asset,rev:2,superseded:true}],[{id:'V',rev:1}]).length);
 assert.ok(referenceInputIssues(r,[asset],[{id:'V',rev:2}]).length);
});
test('reanalysis retires missing or retyped shots without erasing original history',()=>{
 const state={sources:[{id:'V',rev:1,url:'https://example.com/v.mp4',duration:10}],library:[],analyses:{},recipes:[]};
 const video={videoId:'v',sourceId:'V',sourceRev:1,url:state.sources[0].url,raw:'Original',analysis:{category:'猫砂盆',segments:[{label:'A',start:0,end:1,visual:'Opening'},{label:'B',start:1,end:3,visual:'Feature'}]}};
 const first=importReverseBatch(state,{videos:[video]}).state;first.library.forEach(a=>a.confirmed=true);const old=structuredClone(first.library);
 video.analysis.segments=[{label:'B',start:0,end:2,visual:'New information'}];video.raw='New original';
 const next=importReverseBatch(first,{videos:[video]}).state;
 assert.ok(old.every(a=>next.library.find(x=>x.id===a.id).superseded));
 assert.ok(next.library.filter(a=>a.superseded).every(a=>!a.confirmed&&!a.adapted));
 const current=next.library.filter(a=>!a.superseded);assert.equal(current.length,1);assert.equal(current[0].kind,'S');assert.ok(current[0].id.startsWith('S'));assert.ok(!current[0].confirmed);
 assert.equal(next.analysisRecords[old[0].analysisRef].segments.length,2);assert.ok(first.library.every(a=>a.confirmed));
});
test('retired references cannot be selected again by category filters',()=>{
 assert.deepEqual(categoryLibrary([{id:'old',categoryKey:'vanity',superseded:true},{id:'new',categoryKey:'vanity'}],{name:'化妆台'}).map(a=>a.id),['new']);
});
test('assessment return supports format-only compatibility and detailed syntax failures',()=>{
 const c=adaptationContext({id:'R',rev:1,parts:[{asset:{id:'H',kind:'H'},duration:3}]},{asin:'B0EXAMPLE1',rev:1,facts:[]});
 const row={assetId:'H',title:'我方镜头',text:'文案',visual:'画面',factIds:[],scores:Object.fromEntries(['facts','execution','materials','logic'].map(k=>[k,{value:0,reason:'待核实'}])),blockers:[],risks:[]};
 const raw=JSON.stringify({requestId:c.requestId,productKey:c.productKey,productRev:c.productRev,rows:[row]}).replace(/}$/,',}');
 assert.equal(parseAssessment(raw,c).rows[0].visual,'画面');
 assert.throws(()=>parseAssessment('{"rows":[}',c),/JSON格式|不完整/);
 assert.throws(()=>parseAssessment('{"rows":[]}',c),/镜头.*空/);
});
