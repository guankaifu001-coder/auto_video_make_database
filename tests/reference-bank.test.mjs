import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildBank,videoKey} from '../demo/reference-bank.mjs';
import {videoLabel,clipName,secondsLabel} from '../demo/reference-labels.mjs';
const s={product:{name:'组合沙发',asin:'B',market:'DE'},canvasCreation:{},sources:[]};
const key='7685779310640188705',source={id:'HIST-1',title:'L-Shaped Modular Sofa with Chaise Corduroy',url:'https://videos.local/'+key+'.mp4'};
const a={id:'S01',sourceId:'HIST-1',kind:'S',title:'面料近景',start:1,end:4,text:'原文',factId:'P99',origin:'reverse'};
const item={type:'reference',id:'LIB-one',owner:{productAsin:'A',market:'DE'},payload:{asset:a,source}};
const history=[{status:'reviewed',video:{id:key,url:source.url},sourceSnapshot:source,ourProduct:s.product,analysis:{segments:[{...a,start:'1'}]}}];
test('跨项目按视频和时间合并，保留不同商品的历史归属，过滤竞品事实',()=>{
 const result=buildBank(s,[],{assets:[item],history});
 assert.equal(result.initial,'product');
 assert.equal(result.scopes.global.length,1);
 assert.deepEqual([...result.scopes.product[0].owners],['A','B']);
 const ref=result.scopes.all[0].ref;
 assert.equal(ref.sharedAssetId,item.id);
 assert.equal(ref.factId,undefined);
 assert.equal(ref.confirmed,false);
 assert.equal(ref.sourceSnapshot.url,source.url);
 assert.equal(buildBank({...s,product:{...s.product,market:'UK'}},[],{history}).initial,'all');
});
test('优先显示当前视频，视频编号跨网址一致，不把上次的其他类目当作当前视频',()=>{
 const r=buildBank({...s,candidatePicks:[{url:'https://shop.local/video/'+key+'?token=x'}]},[],{assets:[item]});
 assert.equal(r.initial,'current');
 assert.equal(videoKey({id:'REV-'+key}),key);
 const other=buildBank({...s,sources:[{...source,title:'梳妆台'}],product:{...s.product,name:'猫砂盆'}},[],{assets:[item]});
 assert.equal(other.current.size,0);
 assert.equal(other.scopes.all.length,0);
 assert.equal(other.scopes.global.length,1);
});
test('回收站、样例、已替换、原创和缺少时间的片段不会再次加入',()=>{
 const assets=[{...item,deletedAt:1},...[{origin:'demo'},{origin:'own'},{superseded:true},{end:0}].map(changes=>({...item,payload:{source,asset:{...a,...changes}}}))];
 assert.equal(buildBank(s,[],{assets,history}).scopes.global.length,0);
});
test('使用中文区分视频及片段，标题与画面冲突时标记复核',()=>{
 const title='[2 Packages]Hzuaneri 135 cm Dressing Table with 10 LED Lights, 8 Drawers';
 const label=videoLabel({title},{id:'vanity'},[a]);
 assert.equal(label.short,'带灯梳妆台 · 135 厘米、8 个抽屉');
 assert.equal(label.original,title);
 assert.match(clipName({kind:'H',title:'钩子',visual:'客厅挂钟和水族缸'}),/客厅/);
 assert.equal(secondsLabel(4),'4 秒');
 const asset={...item,payload:{source:{...source,title},asset:{...a,visual:'在沙发上落座'}}};
 assert.ok(buildBank(s,[],{assets:[asset]}).scopes.global[0].needsReview);
});
