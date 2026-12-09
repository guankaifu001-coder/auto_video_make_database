import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productType,matchingCandidates,mainProductImage} from '../demo/product-match.mjs';
const candidates=[{title:'HEPA air purifier',country:'GB',gmv:2},{title:'Automatic Self-Cleaning Cat Litter Box',category:'宠物用品/猫砂盆、猫厕所',gmv:8},{title:'Tofu Cat Litter - natural clumping litter',category:'宠物用品/猫砂盆、猫厕所',gmv:99},{title:'Cat tree with scratching posts',gmv:3},{title:'Modular U-shaped Sofa Couch',gmv:7}];
test('precise product tags do not match unrelated products in a broad category',()=>{
 assert.equal(productType({title:'智能宠物空气净化器 · HEPA 过滤'}).id,'air-purifier');
 assert.equal(matchingCandidates({title:'宠物空气净化器'},candidates.slice(1)).items.length,0);
 assert.deepEqual(matchingCandidates({title:'自清洁猫厕所'},candidates).items.map(x=>x.title),['Automatic Self-Cleaning Cat Litter Box']);
 assert.equal(productType({title:'Fur & Bone 30L Cat Litter - Wooden Pellets'}).id,'cat-litter');
 assert.equal(productType({title:'猫砂除味配件，用于自清洁猫砂盆'}).id,'pet-deodorizer');
 assert.equal(productType({title:'猫砂盆垃圾袋，便于收集与处理宠物废物'}).id,'litter-bag');
 assert.equal(matchingCandidates({title:'Unknown widget',category:'宠物家具'},candidates).items.length,0);
 assert.equal(matchingCandidates({title:'化妆台'},candidates).items.length,0);
});
test('images belong to the displayed exact variant, including truthful missing state',()=>{
 assert.equal(mainProductImage({images:['https://example.com/a.jpg']}),'https://example.com/a.jpg');
 assert.equal(mainProductImage({images:[]}), '');assert.equal(mainProductImage({images:['javascript:alert(1)']}),'');
});
import {renderCandidates,renderOurProducts} from '../demo/our-products.mjs';
test('real candidate renderer shows none for purifier instead of broad pet fallback',()=>{
 const product={name:'智能宠物空气净化器',ourPick:{spu:'FAP25-1112',asin:'B0GDFFY4Z1',site:'DE',category:'宠物家具'}};
 const html=renderCandidates({state:{product,candidatePicks:[]}});
 assert.ok(html.includes('candidate-no-match'));assert.ok(html.includes('无匹配商品'));assert.ok(!html.includes('<article class="cand">'));
 const rows=renderOurProducts({state:{product,ourCategory:'宠物家具'}});assert.ok(rows.includes('catalog/product-images/'));assert.ok(rows.includes('data-original-src='));
});
import {filterCandidatePicks} from '../demo/our-products.mjs';
test('pet bed has no forced litter reference and stale cross-type selections cannot continue',()=>{
 const product={name:'冷暖智能宠物床',ourPick:{spu:'PCR26-1478',category:'宠物家具'}};
 const picks=[{id:'old',url:'https://live.kalowave.cn/video/123.mp4'}];
 assert.deepEqual(matchingCandidates(product,candidates).items,[]);
 assert.deepEqual(filterCandidatePicks(product,picks),[]);
 const html=renderCandidates({state:{product,candidatePicks:picks}});
 assert.ok(html.includes('无匹配商品'));assert.ok(!html.includes('同类目近似'));assert.match(html,/data-action="go-decompose" disabled/);
});

test('observed German tofu consumable is not a cat toilet despite misleading title term',()=>{
 const title='COTTECOTA 7+1 Katzentoilette, 6 l Bio-Tofu (pflanzlich), Vanille, Kaffee und Lavendel, natürlicher Katzenbettung, staubfrei, klumpende natürliche Streu';
 assert.equal(productType({title}).id,'cat-litter');assert.deepEqual(matchingCandidates({name:'JUMMICO 自洁式猫砂盆'},[{title}]).items,[]);
 assert.equal(productType({title:'Automatic Self Cleaning Cat Litter Box 90L, suitable for tofu litter'}).id,'litter-box');
});
