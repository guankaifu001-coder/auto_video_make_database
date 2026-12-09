import {test} from 'node:test';
import assert from 'node:assert/strict';
import {batchSources} from '../demo/batch-products.mjs';
test('batch source IDs separate products, dates and sites while preserving existing analysis source identity',()=>{
 const row={'商品ID':'123','商品名称':'Sofa','统计时间':'2026-11-29','国家站点':'GB','成交金额最高视频1':'https://example.com/1.mp4','成交金额最高视频3':'https://example.com/3.mp4'};
 const a=batchSources([{entry:{key:'1',kind:'daily'},row},{entry:{key:'2',kind:'daily'},row:{...row,'国家站点':'DE'}}],[]);
 assert.equal(a.length,6);assert.equal(new Set(a.map(s=>s.id)).size,6);assert.equal(a.filter(s=>s.enabled).length,4);
 a[0].duration=12;a[0].rev=4;
 const b=batchSources([{entry:{key:'1',kind:'daily'},row}],a);
 assert.equal(b[0].id,a[0].id);assert.equal(b[0].duration,12);assert.equal(b[0].rev,4);
});
