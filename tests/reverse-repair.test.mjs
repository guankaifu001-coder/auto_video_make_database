import test from 'node:test';import assert from 'node:assert/strict';
import {startRepair,checkRepair,repairFeedback,repairSession} from '../demo/reverse-repair.mjs';
const raw='{"product":"印有 "BOX" 字样","segments":[{"label":"B","start":0,"end":2,"visual":"展示"}]}';
const fixed=JSON.stringify({product:'印有 "BOX" 字样',segments:[{label:'B',start:0,end:2,visual:'展示'}]});
const make=()=>({sources:[{id:'V1',rev:1,url:'https://example.invalid/1.mp4'}]});
test('repair preserves original and records syntax-only success without approving source',()=>{const s=make();startRepair(s,'V1',raw);const result=checkRepair(s,'V1',fixed);assert.equal(result.analysis.segments[0].end,2);assert.equal(repairSession(s,'V1').original,raw);assert.equal(repairSession(s,'V1').status,'validated');assert.ok(!s.analyses);assert.match(repairFeedback(s,'V1'),/未转义/);});
test('changed time, extra shot and stale source cannot replace original',()=>{const s=make();startRepair(s,'V1',raw);assert.throws(()=>checkRepair(s,'V1',fixed.replace('"end":2','"end":3')),/内容|时间/);assert.equal(repairSession(s,'V1').status,'needs-review');s.sources[0].rev++;assert.throws(()=>checkRepair(s,'V1',fixed),/来源.*变化/);});
test('failed repair gives current diagnostics for another round and retains previous attempts',()=>{const s=make();startRepair(s,'V1',raw);assert.throws(()=>checkRepair(s,'V1','{"segments":['),/不完整/);assert.equal(repairSession(s,'V1').attempts.length,1);assert.match(repairFeedback(s,'V1'),/上轮/);});
