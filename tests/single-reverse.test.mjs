import {test} from 'node:test';
import assert from 'node:assert/strict';
import {latestJobs,latestJob,sameVideo,reverseStatus} from '../demo/single-reverse.mjs';
import {promptForOne,manualReference} from '../demo/single-handoff.mjs';

const product={market:'DE',asin:'SOFA',name:'我方规格仅用于归档'};
const item={title:'Original',url:'https://live.kalowave.cn/video/12345.mp4',videoId:'12345'};
const input={product,items:[item]};
const waiting={...product,total:1,id:'a',status:'needs_attention',firstVideo:item.videoId};
const done={...waiting,id:'b',status:'done',projectId:'saved',count:2};

test('one task keeps retry identity and other sites, collapses stale pauses',()=>{
 const second={...waiting,id:'retry',retryOf:'a'};
 assert.deepEqual(latestJobs([second,waiting]),[second]);
 assert.equal(latestJob([second,waiting],'a'),second);
 const other={...done,market:'UK',id:'c'};
 const visible=latestJobs([done,second,waiting,other]);
 assert.deepEqual(visible,[done,other]);
 assert.equal(sameVideo(visible,input),done);
 assert.equal(sameVideo([other],input),undefined);
});
test('disconnected, waiting, recovery and payment require distinct actions',()=>{
 assert.equal(reverseStatus(waiting,false)[2],'connect');
 assert.equal(reverseStatus({...waiting,status:'waiting_reply'},true)[2],'working');
 assert.equal(reverseStatus({...waiting,submittedAt:1},true)[2],'recover');
 assert.equal(reverseStatus({...waiting,error:'无法确认本次免费'},true)[2],'metered');
 assert.equal(reverseStatus(done,false)[2],'done');
 assert.equal(reverseStatus(null,false,true)[2],'reuse');
});
test('manual task contains the reference without our own specs, and binds one response',()=>{
 const prompt=promptForOne(item);
 assert.ok(prompt.includes(item.url)&&prompt.includes('"12345"'));
 assert.ok(!prompt.includes(product.name));
 const result={videoId:item.videoId,duration_seconds:2,segments:[{label:'B',start:0,end:2,visual:'产品特写'}]};
 const payload=manualReference(input,JSON.stringify(result));
 assert.deepEqual(payload.items[0].analysis,result);
 assert.equal(payload.product.asin,product.asin);
 assert.equal(payload.items.length,1);
 assert.throws(()=>manualReference(input,prompt),/任务或模板/);
 assert.throws(()=>manualReference(input,JSON.stringify({...result,videoId:'678'})),/编号不匹配/);
 assert.throws(()=>manualReference(input,JSON.stringify({...result,duration_seconds:1})),/时间无效/);
 assert.throws(()=>manualReference(input,JSON.stringify({...result,segments:[]})),/列表为空/);
 assert.throws(()=>manualReference({...input,items:[item,item]},'{}'),/一条/);
});
