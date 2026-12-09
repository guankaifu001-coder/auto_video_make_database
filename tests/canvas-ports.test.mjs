import test from 'node:test';import assert from 'node:assert/strict';
import {connectCanvasPorts,renderPorts,curvePath,canvasConnections,COMBO_NODE} from '../demo/canvas-ports.mjs';
import {reviewConnection} from '../demo/selling-match.mjs';
const make=()=>({product:{name:'猫砂盆',asin:'A',rev:1,facts:[{id:'P1',text:'我方事实',verified:true}]},library:[{id:'S',kind:'S',origin:'reverse',categoryKey:'litter-box',confirmed:true,rev:1},{id:'H',kind:'H',origin:'own',categoryKey:'litter-box',confirmed:true,rev:1}]});
test('every node has four accessible ports and paths follow the selected sides',()=>{
 const html=renderPorts('S');assert.equal((html.match(/data-cb-port=/g)||[]).length,4);for(const side of ['top','right','bottom','left'])assert.ok(html.includes(`data-cb-port="${side}"`));
 assert.match(curvePath({x:1,y:2,side:'top'},{x:10,y:20,side:'bottom'}),/^M1,2 C1,-43 10,65 10,20$/);
});
test('ports create real reviewed mappings, keep endpoint geometry and do not approve by drawing',()=>{
 const s=make(),e=connectCanvasPorts(s,{nodeId:'S',side:'right'},{nodeId:'FACT-P1',side:'left'});assert.equal(e.kind,'match');assert.equal(s.sellingConnections[0].reviewed,false);
 assert.throws(()=>connectCanvasPorts(s,{nodeId:'FACT-P1',side:'top'},{nodeId:COMBO_NODE,side:'bottom'}),/审阅/);
 reviewConnection(s,e.matchId,true);connectCanvasPorts(s,{nodeId:'FACT-P1',side:'top'},{nodeId:COMBO_NODE,side:'left'});assert.deepEqual(s.selection.selling,['S']);
 connectCanvasPorts(s,{nodeId:'S',side:'top'},{nodeId:'FACT-P1',side:'bottom'});assert.equal(s.canvasConnections.filter(x=>x.kind==='match').length,1);assert.equal(s.sellingConnections[0].reviewed,true);assert.equal(s.canvasConnections.find(x=>x.kind==='match').from.side,'top');
});
test('hook to combination affects selection; invalid and cross-product nodes are rejected',()=>{
 const s=make();connectCanvasPorts(s,{nodeId:COMBO_NODE,side:'top'},{nodeId:'H',side:'bottom'});assert.equal(s.selection.hook,'H');
 assert.throws(()=>connectCanvasPorts(s,{nodeId:'H',side:'top'},{nodeId:'H',side:'left'}),/自身/);
 assert.throws(()=>connectCanvasPorts(s,{nodeId:'H',side:'top'},{nodeId:'missing',side:'left'}),/变化|品类/);
 s.product.asin='B';assert.equal(canvasConnections(s).length,0);
});
