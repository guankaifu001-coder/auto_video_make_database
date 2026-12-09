import test from 'node:test';import assert from 'node:assert/strict';
import {libraryChoices,addCanvasReference,canvasLibrary} from '../demo/canvas-library.mjs';
import {recipeCategoryIssues,syncCategoryState} from '../demo/library-category.mjs';
import {refreshRecipeInputs} from '../demo/operator-flow.mjs';
const make=()=>({product:{asin:'A',name:'猫砂盆'},sources:[],analysisRecords:{},library:[{id:'H1',kind:'H',categoryKey:'litter-box',origin:'reverse',confirmed:true},{id:'H2',kind:'H',categoryKey:'vanity',origin:'reverse',confirmed:true},{id:'S1',kind:'S',categoryKey:'vanity',origin:'reverse',confirmed:true},{id:'C1',kind:'C',categoryKey:'vanity',origin:'demo',confirmed:true},{id:'C2',kind:'C',categoryKey:'vanity',origin:'reverse',confirmed:false}],selection:{hook:'',selling:[],cta:''},recipes:[]});
test('category then role filters existing library without inventing missing hooks or mixing unreviewed material',()=>{
 const s=make();assert.deepEqual(libraryChoices(s,'H','vanity').map(a=>a.id),['H2']);assert.deepEqual(libraryChoices(s,'C','vanity'),[]);
 assert.throws(()=>addCanvasReference(s,'C','vanity','C2'),/校对/);assert.throws(()=>addCanvasReference(s,'H','litter-box','H2'),/品类/);
});
test('manual cross-category import is explicit, scoped to current ASIN and remains an expression reference',()=>{
 const s=make();assert.equal(canvasLibrary(s).length,1);addCanvasReference(s,'H','vanity','H2');addCanvasReference(s,'S','vanity','S1');addCanvasReference(s,'H','vanity','H2');
 assert.equal(s.canvasReferenceImports.length,2);const ref=canvasLibrary(s).find(a=>a.id==='H2');assert.ok(ref.crossCategoryReference);assert.equal(ref.categoryKey,'vanity');
 syncCategoryState(s);assert.equal(s.selection.hook,'H2');assert.deepEqual(s.selection.selling,['S1']);assert.deepEqual(recipeCategoryIssues({parts:[{asset:ref}]},s.product,[],{}),[]);
 s.product={asin:'B',name:'猫砂盆'};assert.equal(canvasLibrary(s).length,1);assert.ok(recipeCategoryIssues({parts:[{asset:ref}]},s.product,[],{}).length);
});
test('reference category changes can be reimported; refreshing the same product keeps explicit reference scope',()=>{
 const s=make();s.product.rev=1;addCanvasReference(s,'H','vanity','H2');const r={rev:1,productRev:1,parts:[{asset:canvasLibrary(s).find(a=>a.id==='H2'),duration:3}],checks:[]};
 s.product.rev=2;refreshRecipeInputs(r,s.product,s.library);assert.deepEqual(recipeCategoryIssues(r,s.product,[],{}),[]);
 s.library.find(a=>a.id==='H2').categoryKey='sofa';addCanvasReference(s,'H','sofa','H2');assert.equal(s.canvasReferenceImports.length,1);assert.equal(canvasLibrary(s).find(a=>a.id==='H2').referenceCategory,'sofa');
});
test('previous-library imports restore their exact archived video source rather than borrowing the current video',()=>{
 const s=make(),a=s.library.find(a=>a.id==='H2');Object.assign(a,{sourceId:'old',sourceRev:2,sourceSnapshot:{id:'old',rev:2,url:'https://example.com/old.mp4',duration:8}});
 addCanvasReference(s,'H','vanity','H2');assert.equal(s.referenceSources[0].id,'old');assert.equal(s.referenceSources[0].rev,2);assert.equal(s.sources.length,0);
});
