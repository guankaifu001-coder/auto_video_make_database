import test from 'node:test';
import assert from 'node:assert/strict';
import {extractAnalysisJson,extractAnalysisResult} from '../demo/reverse-import.mjs';
const sample={product:'参考产品',segments:[{label:'B',start:0,end:2,visual:'画面里的 ,} 和逗号，不得改变'}]};
test('complete JSON, fenced JSON and analysis wrapper preserve observations',()=>{
 for(const raw of [JSON.stringify(sample),'说明\n```json\n'+JSON.stringify(sample)+'\n```',JSON.stringify({analysis:sample})])assert.deepEqual(extractAnalysisJson(raw),sample);
});
test('empty, absent and wrong-type segments have distinct actionable errors',()=>{
 assert.throws(()=>extractAnalysisJson('{"product":"产品"}'),/缺少.*segments/);
 assert.throws(()=>extractAnalysisJson('{"segments":[]}'),/镜头列表为空/);
 assert.throws(()=>extractAnalysisJson('{"segments":{}}'),/segments.*数组/);
});
test('truncated and invalid JSON report the actual failure rather than missing segments',()=>{
 assert.throws(()=>extractAnalysisJson('{"segments":[{"label":"B"}'),/不完整|截断/);
 assert.throws(()=>extractAnalysisJson('{"segments": [}, "product":"x"}'),/JSON格式.*第.*行/);
 assert.throws(()=>extractAnalysisJson('视频无法读取'),/未找到JSON.*完整/);
});
test('safe format compatibility is explicit and leaves quoted content intact',()=>{
 const raw='{"product":"参考产品", "segments":[{"label":"B","start":0,"end":2,"visual":"第一行\n第二行 ,}",},],}';
 const result=extractAnalysisResult(raw);
 assert.equal(result.analysis.segments[0].visual,'第一行\n第二行 ,}');
 assert.ok(result.warnings.length);assert.equal(result.analysis.segments[0].end,2);
});
test('multiple analysis objects must not silently import the first video',()=>{
 assert.throws(()=>extractAnalysisJson(JSON.stringify(sample)+'\n'+JSON.stringify({...sample,product:'另一条视频'})),/多个.*只粘贴/);
});
test('missing quotes, unknown keys and times are never invented',()=>{
 assert.throws(()=>extractAnalysisJson('{segments:[]}'),/JSON格式/);
 assert.throws(()=>extractAnalysisJson('{"镜头":[{}]}'),/缺少.*segments/);
 const result=extractAnalysisJson('{"segments":[{"label":"B"}]}');assert.equal(result.segments[0].start,undefined);
});
test('unescaped quoted product labels in separate lines retain words with explicit warning',()=>{
 const raw='{\n"product":"铭牌印有 "Automatic Cat Litter Box" 字样",\n"segments":[{"label":"B","start":0,"end":2}]}';
 const result=extractAnalysisResult(raw);assert.equal(result.analysis.product,'铭牌印有 "Automatic Cat Litter Box" 字样');assert.match(result.warnings.join('；'),/未转义/);
});
