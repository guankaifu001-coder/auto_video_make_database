import test from 'node:test';import assert from 'node:assert/strict';
import {connectCanvasPorts,COMBO_NODE} from '../demo/canvas-ports.mjs';
import {connectSelling,reviewConnection} from '../demo/selling-match.mjs';
const make=()=>({product:{asin:'A',name:'猫砂盆',rev:1,facts:[{id:'P',text:'我方已核实卖点',verified:true}]},library:['H','S','S2','C'].map(id=>({id,kind:id.startsWith('S')?'S':id,origin:'reverse',confirmed:true,categoryKey:'litter-box',rev:1,title:id})),selection:{hook:'',selling:[],cta:''}});
const port=(nodeId,side='right')=>({nodeId,side});
test('product selling card connects to ending and selects real own facts without requiring a fake reference',()=>{
 const s=make();connectCanvasPorts(s,port('H'),port('FACT-P','left'));const e=connectCanvasPorts(s,port('FACT-P'),port('C','left'));assert.equal(e.kind,'sequence');assert.equal(s.selection.cta,'C');assert.equal(s.selection.selling.length,1);
 const own=s.library.find(a=>a.id===s.selection.selling[0]);assert.equal(own.origin,'own');assert.equal(own.factId,'P');
 connectCanvasPorts(s,port('C'),port(COMBO_NODE,'left'));assert.equal(s.selection.cta,'C');
});
test('A to B to C updates selection, preserves pending matching review and works in reverse gesture direction',()=>{
 const s=make(),match=connectSelling(s,'S','P');connectCanvasPorts(s,port('S'),port('FACT-P','left'));connectCanvasPorts(s,port('C','top'),port('FACT-P','bottom'));connectCanvasPorts(s,port('H'),port('S','left'));
 assert.equal(s.selection.hook,'H');assert.equal(s.selection.cta,'C');assert.deepEqual(s.selection.selling,['S']);assert.equal(s.sellingConnections[0].reviewed,false);
 reviewConnection(s,match.id,true);connectCanvasPorts(s,port('FACT-P','top'),port('C','bottom'));assert.equal(s.sellingConnections[0].reviewed,true);
});
test('selling sequence reorders script parts and cyclic or invalid links leave data untouched',()=>{
 const s=make();connectCanvasPorts(s,port('H'),port('S2','left'));connectCanvasPorts(s,port('S2'),port('S','left'));assert.deepEqual(s.selection.selling,['S2','S']);const before=structuredClone(s);
 assert.throws(()=>connectCanvasPorts(s,port('S'),port('S2','left')),/循环/);assert.deepEqual(s,before);
 assert.throws(()=>connectCanvasPorts(s,port('H'),port('C','left')),/卖点/);assert.deepEqual(s,before);
});
