import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHandoff,handoffText} from '../demo/handoff.mjs';
test('reverse handoff ignores all own product and selected product facts',()=>{
 const source={id:'V',url:'https://example.com/reference.mp4',title:'Reference title',enabled:true,selectedContext:{容量:'OWN-SECRET-90L'}};
 const state={product:{name:'OWN-SECRET-JUMMICO',asin:'OWN-SECRET-ASIN',facts:[{text:'OWN-SECRET-10days'}]},sources:[source]};
 const p=buildHandoff(state).items[0].prompt;
 assert.ok(!p.includes('OWN-SECRET'));assert.ok(p.includes(source.url));assert.ok(p.includes('仅标题宣称'));assert.ok(p.includes('不推断'));assert.ok(p.includes('text_en'));assert.ok(p.includes('原语言'));
 assert.equal(handoffText('prompt','V',state),p);
 assert.equal(buildHandoff({...state,product:{name:'Another product'}}).items[0].prompt,p);
});

test('automatic Python reverse and browser handoff use the same schema and rules',async()=>{
 const {execFileSync}=await import('node:child_process');const {referenceAnalysisPrompt}=await import('../demo/reverse-prompt.mjs');
 const expected=referenceAnalysisPrompt({url:'https://example.com/video.mp4',title:'Reference'});
 const actual=execFileSync('python',['-c',"from pipeline.reverse_prompt import reference_analysis_prompt; import sys; sys.stdout.buffer.write(reference_analysis_prompt('https://example.com/video.mp4','Reference').encode('utf-8'))"],{encoding:'utf8'});
 assert.deepEqual(JSON.parse(actual.slice(actual.lastIndexOf('严格按以下结构返回JSON（示例内容必须替换为真实观察）：')+'严格按以下结构返回JSON（示例内容必须替换为真实观察）：'.length)),JSON.parse(expected.slice(expected.lastIndexOf('严格按以下结构返回JSON（示例内容必须替换为真实观察）：')+'严格按以下结构返回JSON（示例内容必须替换为真实观察）：'.length)));
 assert.ok(actual.includes('仅标题宣称'));assert.ok(actual.includes('不推断'));
});
