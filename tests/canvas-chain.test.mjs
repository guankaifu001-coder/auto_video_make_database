import test from 'node:test';import assert from 'node:assert/strict';
import {connectCanvasPorts,canvasChain,syncCanvasChain,COMBO_NODE} from '../demo/canvas-ports.mjs';
const make=()=>({product:{asin:'A',name:'猫砂盆',rev:1,facts:[{id:'P1',text:'事实1',verified:true},{id:'P2',text:'事实2',verified:true}]},library:['H','S1','S2','SX','C'].map(id=>({id,kind:id.startsWith('S')?'S':id,origin:'reverse',confirmed:true,categoryKey:'litter-box',rev:1,title:id})),selection:{hook:'H',selling:['SX'],cta:'C'}});
const p=(nodeId,side='right')=>({nodeId,side});
test('a hook-rooted path uses only reachable nodes, merges reference/product nodes, and ends at C then combo',()=>{
 const s=make();connectCanvasPorts(s,p('H'),p('S1','left'));connectCanvasPorts(s,p('S1'),p('FACT-P1','left'));connectCanvasPorts(s,p('FACT-P1'),p('S2','left'));connectCanvasPorts(s,p('S2'),p('FACT-P2','left'));connectCanvasPorts(s,p('FACT-P2'),p('C','left'));connectCanvasPorts(s,p('C'),p(COMBO_NODE,'left'));
 const chain=canvasChain(s);assert.equal(chain.complete,true);assert.deepEqual(chain.selection.selling,['S1','S2']);assert.equal(chain.selection.hook,'H');assert.equal(chain.selection.cta,'C');assert.ok(!chain.nodeIds.includes('SX'));
 assert.equal(s.sellingConnections.length,2);assert.ok(s.sellingConnections.every(x=>!x.reviewed));
});
test('incomplete chain is explicit and does not include stale checkbox selections',()=>{
 const s=make();connectCanvasPorts(s,p('H'),p('S1','left'));assert.deepEqual(s.selection.selling,['S1']);assert.equal(s.selection.cta,'');assert.equal(canvasChain(s).complete,false);
 connectCanvasPorts(s,p('S1'),p('C','left'));assert.equal(canvasChain(s).complete,false);assert.ok(canvasChain(s).issues.some(x=>x.includes('组合')));
 connectCanvasPorts(s,p('C'),p(COMBO_NODE,'left'));assert.equal(canvasChain(s).complete,true);
 s.canvasConnections=s.canvasConnections.filter(x=>x.kind!=='sequence');syncCanvasChain(s);assert.equal(canvasChain(s).complete,false);
});
test('reference to own product is matching, own product to next reference is ordering, reverse cycles are rejected',()=>{
 const s=make();connectCanvasPorts(s,p('H'),p('S1','left'));connectCanvasPorts(s,p('S1'),p('FACT-P1','left'));const e=connectCanvasPorts(s,p('FACT-P1'),p('S2','left'));assert.equal(e.kind,'sequence');assert.equal(s.sellingConnections.length,1);
 const before=structuredClone(s);assert.throws(()=>connectCanvasPorts(s,p('S2'),p('S1','left')),/循环/);assert.deepEqual(s,before);
});
