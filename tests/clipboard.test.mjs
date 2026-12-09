import {test} from 'node:test';
import assert from 'node:assert/strict';
import {copyText} from '../demo/clipboard.mjs';
test('LAN HTTP uses synchronous compatible copy without requiring clipboard permission',async()=>{
 let copied='';const status=await copyText('link\n提示词',{secure:false,clipboard:undefined,legacy:t=>{copied=t;return true;},manual:()=>assert.fail('manual fallback should not open')});
 assert.equal(status,'copied');assert.equal(copied,'link\n提示词');
});
test('denied modern and legacy writers lead to selected manual text, never a fake copied message',async()=>{
 let selected='';const status=await copyText('全部脚本\nsecond line',{secure:true,clipboard:{writeText:async()=>{throw Error('denied');}},legacy:()=>false,manual:t=>selected=t});
 assert.equal(status,'manual');assert.equal(selected,'全部脚本\nsecond line');
});
test('secure clipboard path succeeds without creating selection dialogs',async()=>{
 let result='';assert.equal(await copyText('hello',{secure:true,clipboard:{writeText:async t=>result=t},legacy:()=>assert.fail('unneeded legacy'),manual:()=>assert.fail('unneeded dialog')}),'copied');assert.equal(result,'hello');
});
