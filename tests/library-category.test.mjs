import test from 'node:test';import assert from 'node:assert/strict';
import {categoryOfProduct,categoryOfAsset,categoryLibrary,categoryRecipes,cleanCategorySelection,recipeCategoryIssues} from '../demo/library-category.mjs';
const vanity={name:'JUMMICO 化妆台',category:'化妆台类'},sofa={name:'Devoko 沙发床'},cat={name:'JUMMICO 自洁猫砂盆',category:'宠物家具'};
const lib=[{id:'HV',kind:'H',sourceSnapshot:{title:'Vanity table'}},{id:'SV',kind:'S',categoryKey:'vanity'},{id:'CV',kind:'C',origin:'own',createdForProduct:vanity},{id:'HS',kind:'H',sourceSnapshot:{title:'Sofa bed'}},{id:'HC',kind:'H',sourceSnapshot:{title:'Self cleaning cat litter box'}},{id:'HU',kind:'H',title:'完整产品全景'}];
test('library and H/S/C choices use the same exact product category, unknown is not assigned current category',()=>{
 assert.equal(categoryOfProduct(vanity).id,'vanity');assert.equal(categoryOfProduct(cat).id,'litter-box');assert.deepEqual(categoryLibrary(lib,vanity).map(a=>a.id),['HV','SV','CV']);assert.equal(categoryOfAsset(lib[5]).id,'unknown');assert.equal(categoryLibrary(lib,sofa)[0].id,'HS');
});
test('category changes clear incompatible picks and filter mixed or other category saved recipes',()=>{
 assert.deepEqual(cleanCategorySelection({hook:'HS',selling:['SV','HC'],cta:'CV'},lib,vanity),{hook:'',selling:['SV'],cta:'CV'});
 const recipes=[{id:'good',parts:['HV','SV','CV'].map(id=>({asset:lib.find(a=>a.id===id)}))},{id:'mixed',parts:['HS','SV','CV'].map(id=>({asset:lib.find(a=>a.id===id)}))},{id:'unknown',parts:[{asset:lib[5]}]}];
 assert.deepEqual(categoryRecipes(recipes,vanity).map(r=>r.id),['good']);assert.ok(recipeCategoryIssues(recipes[1],vanity).length);assert.deepEqual(categoryRecipes(recipes,cat),[]);
});
test('source metadata categorizes legacy assets, manual correction overrides it, broad pet category never leaks',()=>{
 const a={id:'H',sourceId:'V',analysisRef:'AR'};const refs=[{id:'V',title:'Unknown video'}],records={AR:{originalStructured:{product:'智能猫砂盆',category:'宠物家具'}}};
 assert.equal(categoryOfAsset(a,refs,records).id,'litter-box');assert.equal(categoryOfAsset({...a,categoryKey:'vanity'},refs,records).id,'vanity');assert.deepEqual(categoryLibrary([{id:'P',category:'宠物家具'}],cat),[]);
});
