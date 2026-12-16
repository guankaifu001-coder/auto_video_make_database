import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractAnalysisResult} from '../demo/reverse-json.mjs';
import {referenceAnalysisPrompt,formatRepairPrompt} from '../demo/reverse-prompt.mjs';

test('quoted narration and labels are accepted without changing observed words or times',()=>{
 const raw=`{
 "product": "铭牌印有 "AUX" 字样",
 "segments": [{
 "label":"B",
 "start":0,
 "end":5,
 "visual":"屏幕有 "AUX"，没有手机画面",
 "evidence":"口播可确认：0.4-3.6s"this is my new smart self cleaning cat litter box""
 }],
 "hooks":[],
 "notes":"保留已有转义 \\"quoted\\" 与逗号 ,}"
}`;
 const result=extractAnalysisResult(raw);
 assert.equal(result.analysis.product,'铭牌印有 "AUX" 字样');
 assert.equal(result.analysis.segments[0].evidence,'口播可确认：0.4-3.6s"this is my new smart self cleaning cat litter box"');
 assert.equal(result.analysis.segments[0].end,5);
 assert.equal(result.analysis.notes,'保留已有转义 "quoted" 与逗号 ,}');
 assert.deepEqual(result.analysis.hooks,[]);
 assert.match(result.warnings.join('；'),/引号/);
});
test('actual full response imports all 8 segments with no invented hook',()=>{
 const raw=readFileSync(new URL('./fixtures/jimeng-unescaped-quotes.txt',import.meta.url),'utf8');
 const result=extractAnalysisResult(raw);
 assert.equal(result.analysis.segments.length,8);
 assert.equal(result.analysis.duration_seconds,29.93);
 assert.equal(result.analysis.segments[7].end,29.93);
 assert.equal(result.analysis.segments[0].label,'B');
 assert.equal(result.analysis.hooks.length,0);
 assert.equal(result.analysis.cta.present,false);
 assert.equal(result.analysis.selling_points.length,6);
 assert.ok(result.analysis.notes.includes('"AUX"'));
});
test('ambiguous inline fields, missing syntax and truncated output still fail',()=>{
 for(const raw of ['{"segments":[{"visual":"印有 "AUX""}]}','{\n"product":"x", "other":"say "hi"",\n"segments":[{}]\n}', '{\n"segments":[{\n"visual":"unfinished "AUX"\n', '{\n"segments":[{\n"visual":"unfinished "AUX"\n}]\n}'])assert.throws(()=>extractAnalysisResult(raw));
});
test('prompts prevent repeated narration wrappers and do not restructure repair input',()=>{
 const prompt=referenceAnalysisPrompt({url:'https://example.com/video.mp4'});
 assert.match(prompt,/每个字段单独一行/);assert.match(prompt,/不要再用英文双引号包裹整句口播/);
 const repair=formatRepairPrompt('original');assert.match(repair,/不得套用新模板/);assert.ok(!repair.includes('"start": 0'));assert.ok(repair.includes('\\"AUX\\"'));
});
