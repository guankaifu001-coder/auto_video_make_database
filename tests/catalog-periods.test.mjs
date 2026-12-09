import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aggregateEntry,summaryBySite} from '../demo/catalog-model.mjs';
test('inclusive daily/monthly sums use available observations, preserve missing values and latest evidence date',()=>{
 const e={site:'GB',latest:'2026-11-30',periods:[['2026-11-28',10,2],['2026-11-29',20,3],['2026-11-30',90,9]]};
 const a=aggregateEntry(e,{start:'2026-11-28',end:'2026-11-29'});
 assert.equal(a.gmv,30);assert.equal(a.sales,5);assert.equal(a.observationDate,'2026-11-29');assert.equal(a.periodCount,2);
 assert.equal(aggregateEntry(e,{start:'2026-12-01'}),null);
 assert.equal(aggregateEntry({...e,periods:[['2026-11',null,5]]},{start:'2026-11',end:'2026-11'}).gmv,null);
 assert.deepEqual(summaryBySite([a,{site:'DE',gmv:9,sales:1}]).map(s=>[s.site,s.gmv,s.sales]),[['DE',9,1],['GB',30,5]]);
});
