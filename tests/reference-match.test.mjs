import {test} from 'node:test';
import assert from 'node:assert/strict';
import {topicMatches,focusedEvidence,matchedRows,matchingInput,codexMatchTask,parseMatch} from '../demo/reference-match.mjs';
import {assignFirstFrames,imagineTakes} from '../demo/grok-takes.mjs';
import {analyzedCount} from '../demo/single-reverse.mjs';
import {grokLinkPrompt,reusableReference} from '../demo/single-handoff.mjs';
import {timelineInfo} from '../demo/clip-library.mjs';

const facts=[
 {id:'P01',text:'Spiegel mit LED-Beleuchtung'},
 {id:'P02',text:'Stauraum für Make-up, zwei Schubladen und ein Stuhl'},
 {id:'P03',text:'Ausführliche Anleitung'},
 {id:'P04',text:'Spiegel: 74 cm // Beleuchtung: 11 LED-Lampen // Schubladen: 2'}
];
const refs=[
 {id:'H01',kind:'H',title:'展示LED灯'},
 {id:'S01',kind:'S',title:'插座'},
 {id:'S02',kind:'S',title:'收纳与座椅',visual:'桌面与抽屉'},
 {id:'S03',kind:'S',title:'LED镜滑动与灯光',visual:'灯泡'},
 {id:'C01',kind:'C',title:'全景'}
].map((x,i)=>({...x,start:i,end:i+1,sourceId:'V01'}));
const state={product:{asin:'A',market:'DE',facts}};
const input=matchingInput(state,{},['P01','P02','P03'],refs,'','');
test('only matching features are proposed and evidence is narrowed to the reference',()=>{
 const links=topicMatches(facts,refs,{});
 assert.deepEqual(links.map(x=>[x.factId,x.referenceId]),[['P01','S03'],['P02','S02'],['P04','S03']]);
 assert.equal(focusedEvidence(facts[3].text,refs[3]),'Spiegel: 74 cm // Beleuchtung: 11 LED-Lampen');
 const rows=matchedRows({rows:[]},refs,links,'H01','C01',['IMG01']);
 assert.deepEqual(rows.map(x=>x.factIds),[[],['P01','P04'],['P02'],[]]);
 assert.deepEqual(matchedRows({rows},refs,links,'','',[]).map(x=>x.referenceId),['S03','S02']);
});
test('Codex matching respects product, selection, source scope and explicit exclusions',()=>{
 const task=codexMatchTask(input);
 assert.ok(!task.includes('P04')&&task.includes('S03'));
 const base={requestId:input.requestId,productKey:input.productKey,matches:[{referenceId:'S02',factIds:['P02'],score:88,reason:'收纳'}],unmatched:['P01','P03']};
 const parse=p=>parseMatch(input,JSON.stringify({...base,...p}));
 assert.equal(parse({})[0].factId,'P02');
 assert.throws(()=>parse({productKey:'other'}),/商品/);
 assert.throws(()=>parse({unmatched:[]}),/遗漏/);
 assert.throws(()=>parse({matches:[{...base.matches[0],factIds:['P04']}]}),/卖点编号/);
 assert.throws(()=>parse({matches:[{...base.matches[0],referenceId:'H01'}]}),/参考编号/);
 assert.throws(()=>parse({matches:[...base.matches,...base.matches]}),/重复/);
 assert.deepEqual(parse({matches:[],unmatched:['P01','P02','P03']}),[]);
 assert.notEqual(matchingInput(state,{},['P01'],refs,'','').requestId,input.requestId);
});
test('Grok defaults to the current MP4, isolates product data and recognises every archived video',()=>{
 const item={videoId:'7688742768520350998',url:'https://live.kalowave.cn/video/7688742768520350998.mp4',title:'PRIVATE_SKU'};
 const prompt=grokLinkPrompt(item);
 assert.ok(prompt.includes(item.url+'\n\n')&&!prompt.includes(item.title));
 assert.ok(!grokLinkPrompt(item,true).includes(item.url));
 const row={total:2,firstVideo:'123',count:7,projectId:'p',videoCounts:{'123':4,[item.videoId]:3}};
 assert.equal(analyzedCount(row,item.videoId),3);
 assert.equal(analyzedCount({...row,projectId:null},item.videoId),0);
 assert.equal(analyzedCount(row,'other'),0);
 assert.equal(reusableReference({...state,items:[item]},{state:{sources:[{url:'other',id:'V01'}]}}),undefined);
});
test('first frames maximise valid coverage while keeping authored or user-pinned shots fixed',()=>{
 const img=['IMG01','IMG02','IMG03','IMG06','IMG07'];
 const slots=[{options:img},{options:['IMG01']},{options:['IMG02']},{options:['IMG03','IMG06']},{options:['IMG06']}];
 assert.equal(new Set(assignFirstFrames(slots)).size,5);
 assert.throws(()=>assignFirstFrames([{options:['IMG02'],pin:'IMG01'}]),/首帧/);
 const rows=[{id:'SH01',duration:15,kind:'S',imageIds:img,factIds:[],text:'',grokPrompts:['8秒 IMG06','7秒 IMG02']}];
 const takes=imagineTakes({facts:[]},rows);
 assert.deepEqual(takes.map(x=>[x.duration,x.first]),[[8,'IMG06'],[7,'IMG02']]);
 const changed=imagineTakes({facts:[]},rows,10,false,{[takes[0].key]:'IMG03'});
 assert.deepEqual(changed.map(t=>t.prompt),['8秒 IMG03','7秒 IMG02']);
});
test('a selling-only edit is valid, external finals cannot be mixed as raw clips',()=>{
 const rows=[{clipId:'x',in:0,duration:30}];
 const clip={id:'x',role:'S',reviewed:true,metadata:{duration:30}};
 assert.equal(timelineInfo(rows,[clip]).error,'');
 assert.ok(timelineInfo(rows,[{...clip,role:'F'}]).error);
 assert.ok(timelineInfo(rows,[{...clip,reviewed:false}]).error);
});
