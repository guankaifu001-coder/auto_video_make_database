import {test} from 'node:test';
import assert from 'node:assert/strict';
import {autoReferenceFlow,scriptDocument} from '../demo/auto-reference-flow.mjs';
import {compileAgentFlow} from '../demo/content-flow.mjs';
import {newCreation} from '../demo/generation-package.mjs';
function fixture(){const product={asin:'AUTO',market:'UK',name:'猫砂盆',rev:1,images:['own.png'],facts:[{id:'P1',text:'65L容量，ABS材质，易清洁',verified:false}]};return {product,sources:[{id:'chosen',enabled:true}],library:['H','S','C'].map(kind=>({id:kind,kind,categoryKey:'litter-box',sourceId:'chosen',origin:'reverse',confirmed:false,rev:1,title:kind,text:kind==='S'?'80L capacity stainless steel, easy clean':'product',visual:'产品特写',start:0,end:3})),canvasCreation:newCreation(product)};}
test('automatically wires draft matches without inventing verification and preserves user changes',()=>{const s=fixture();assert.equal(autoReferenceFlow(s).status,'ready');const c=s.canvasCreation;assert.equal(c.segmentMatches.length,3);assert.equal(c.flowGraph.bindings[0].factId,'P1');assert.equal(compileAgentFlow(s).referenceIds.length,3);assert.equal(s.product.facts[0].verified,false);assert.equal(s.library[1].confirmed,false);c.segmentMatches[1].note='user edit';autoReferenceFlow(s);assert.equal(c.segmentMatches[1].note,'user edit');assert.equal(c.autoProposal.matches[0].score>=70,true);});
test('unrelated or disabled references cannot get high matches',()=>{const s=fixture();s.library[1].text='LED light';assert.equal(autoReferenceFlow(s).status,'no_match');const t=fixture();t.sources[0].enabled=false;assert.equal(autoReferenceFlow(t).status,'no_match');});
test('explicit new recommendation archives edits; failed recommendation leaves original intact',()=>{const s=fixture();autoReferenceFlow(s);s.canvasCreation.segmentMatches[1].note='keep my edit';autoReferenceFlow(s,{newVersion:true});assert.equal(s.canvasCreation.workflowDraftHistory.at(-1).segmentMatches[1].note,'keep my edit');s.sources[0].enabled=false;const before=JSON.stringify(s.canvasCreation);assert.equal(autoReferenceFlow(s,{newVersion:true}).status,'no_match');assert.equal(JSON.stringify(s.canvasCreation),before);});
test('full text includes own attributes, review status and edited shots',()=>{const s=fixture();autoReferenceFlow(s);s.canvasCreation.shots=[{id:'H1',kind:'H',title:'开场',duration:15,factIds:['P1'],imageIds:['IMG01'],text:'our product',visual:'own image',blockers:[],referenceIds:['S']}];const text=scriptDocument(s);assert.match(text,/65L/);assert.match(text,/our product/);assert.match(text,/待审阅/);assert.match(text,/80L/);});

import {applySequence} from '../demo/content-flow.mjs';
test('four recommendations and explicit ordering replace old wires',()=>{
 const s=fixture();
 s.product.facts=[1,2,3,4].map(i=>({...s.product.facts[0],id:'P'+i}));
 assert.equal(autoReferenceFlow(s).matches.length,4);
 const c=s.canvasCreation;
 s.library.push({...s.library[1],id:'S2'});
 c.segmentMatches[1].factIds=['P1','P2'];
 c.segmentMatches.splice(1,0,{...c.segmentMatches[1],referenceId:'S2',factIds:['P4']});
 applySequence(s);
 const p=compileAgentFlow(s);
 assert.deepEqual(p.referenceIds,['H','S2','S','C']);
 assert.deepEqual(p.factIds,['P4','P1','P2']);
});
