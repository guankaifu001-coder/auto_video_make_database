import test from 'node:test';
import assert from 'node:assert/strict';
import {splitShot} from '../demo/shot-production.mjs';
import {imagineTakes} from '../demo/grok-takes.mjs';
import {currentCanvas,hasScript,webScript} from '../demo/canvas-stage.mjs';
import {projectNext} from '../demo/operator-flow.mjs';

test('external imports enter review, then production without a synthetic company job',()=>{
 const c={productKey:'["ASIN","DE"]',scriptRequestId:'CREATE-123',scriptOrigin:'external_handoff',shots:[{}]};
 const s={product:{asin:'ASIN',market:'DE'},canvasCreation:c};
 assert.equal(webScript(c),true);
 assert.equal(projectNext(s).step,4);
 c.approvedHash='reviewed';
 assert.equal(projectNext(s).step,5);
 s.product.market='FR';
 assert.equal(currentCanvas(s),null);
 assert.equal(hasScript(currentCanvas(s)),false);
});
test('40 seconds uses all six Codex prompts in order through both splits',()=>{
 const shots=[13,16,11].map((duration,i)=>({duration,id:'SH'+i,title:'shot',text:'Hi. Bye.',factIds:[],visual:'test',imageIds:['IMG02'],grokPrompts:['left'+i,'right'+i]}));
 const rows=shots.flatMap(splitShot);
 assert.equal(rows.length,4);
 const takes=imagineTakes({facts:[]},rows);
 assert.deepEqual(takes.map(r=>r.duration),[7,6,8,8,6,5]);
 assert.deepEqual(takes.map(r=>r.prompt),shots.flatMap(r=>r.grokPrompts));
 assert.ok(imagineTakes({facts:[]},rows,6).every(r=>r.duration<=6&&!/^(left|right)/.test(r.prompt)));
});