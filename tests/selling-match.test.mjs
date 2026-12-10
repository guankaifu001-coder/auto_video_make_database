import test from 'node:test';import assert from 'node:assert/strict';
import {connectSelling,reviewConnection,connectionIssues,captureRecipeConnections,recipeConnectionIssues,productSellingCards,sellingConnections} from '../demo/selling-match.mjs';
const make=()=>({product:{name:'猫砂盆',asin:'A',market:'UK',rev:1,facts:[{id:'P1',text:'我方容量90L',verified:true},{id:'P2',text:'未核实参数',verified:false}]},library:[{id:'S1',kind:'S',categoryKey:'litter-box',origin:'reverse',confirmed:true,rev:1,text:'参考产品65L'}]});
test('reference to product connection requires a separate human review and preserves distinct facts',()=>{
 const s=make(),link=connectSelling(s,'S1','P1');assert.equal(link.reviewed,false);assert.ok(connectionIssues(link,s.product,s.library).length);
 const r={parts:[{asset:s.library[0]}]};captureRecipeConnections(r,s);assert.ok(recipeConnectionIssues(r,s).length);reviewConnection(s,link.id,true);captureRecipeConnections(r,s);assert.deepEqual(recipeConnectionIssues(r,s),[]);assert.equal(r.sellingConnections[0].factText,'我方容量90L');assert.equal(s.library[0].text,'参考产品65L');
});
test('unverified facts, cross-product links and changed versions cannot be silently accepted',()=>{
 const s=make();const candidate=connectSelling(s,'S1','P2');assert.equal(candidate.reviewed,false);assert.throws(()=>reviewConnection(s,candidate.id,true),/核实/);const link=connectSelling(s,'S1','P1');reviewConnection(s,link.id,true);s.library[0].rev++;assert.ok(connectionIssues(link,s.product,s.library).length);assert.throws(()=>reviewConnection(s,link.id,true),/变化/);
 s.product.asin='B';assert.equal(sellingConnections(s).length,0);assert.ok(connectionIssues(link,s.product,s.library).some(x=>x.includes('其他商品')));
});
test('own cards are generated from actual current facts and unknown evidence stays unverified',()=>{
 assert.deepEqual(productSellingCards(make().product).map(x=>[x.factId,x.verified]),[['P1',true],['P2',false]]);
});
