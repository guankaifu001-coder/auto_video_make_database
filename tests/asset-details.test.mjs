import test from 'node:test';import assert from 'node:assert/strict';
import {renderAssetDetails} from '../demo/asset-details.mjs';
const a={id:'S1',kind:'S',title:'完整标题'.repeat(30),text:'完整原文'.repeat(100),translation:'中文全文',visual:'完整动作',segmentKey:'reverse:123:0',analysisRef:'record',sourceId:'V',start:3,end:7};
const s={analysisRecords:{record:{segments:[{key:a.segmentKey}],dna:'真实光线与节奏',notes:'不可确认的机构要求',originalStructured:{segments:[{selling_point:'独立卖点',method:'低角度特写',reason:'证据链理由',custom_action:'附加操作要求'}],cta:{present:false},edit_plan:[{at:3,note:'真实切镜'}],custom_rule:'额外全局约束'}}}};
test('cards expose full copy, all parsed shot fields, global requirements and unknown fields without truncating',()=>{
 const html=renderAssetDetails(a,s);for(const value of [a.text,a.translation,a.visual,'独立卖点','低角度特写','证据链理由','附加操作要求','真实光线与节奏','不可确认的机构要求','真实切镜','额外全局约束'])assert.ok(html.includes(value),value);
 assert.ok(html.includes('未提供'));assert.ok(!html.includes('<details'));
});
test('card data is escaped and original creative is distinguished from observed reference',()=>{
 const html=renderAssetDetails({...a,origin:'own',visual:'<script>alert(1)</script>'},s);assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('我方原创构想'));
});
