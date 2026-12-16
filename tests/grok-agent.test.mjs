import test from 'node:test';
import assert from 'node:assert/strict';
import {agentPlan} from '../demo/grok-agent.mjs';

const photos=[{id:'IMG01'},{id:'IMG02'}];
function sample(){
 const shots=[5,30,5].map((duration,i)=>({
  id:'SH0'+(i+1),kind:'HSC'[i],duration,title:'分镜'+i,visual:'原图平移'+i,emotion:'轻松',
  imageIds:['IMG01','IMG02'],factIds:i===1?['P1']:[],text:['Hook.','First. Second. Third. Fourth.','End.'][i],
  grokPrompts:i===1?['八秒左移 IMG02','七秒推近','八秒右移','七秒拉远']:['原稿'+i]
 }));
 return {source:{shots,goal:'禁止打开抽屉',language:'en-GB',style:'纪实',
  facts:[{id:'P1',text:'已确认'},{id:'P2',text:'无关参数'}]},photos,title:'样品',copy:shots.map(s=>s.text).join(' '),seconds:40};
}
test('Agent keeps reviewed timing, picture references, and all authored instructions in order',()=>{
 const data=sample(),before=structuredClone(data);
 const {text,takes,issue}=agentPlan(data);
 assert.equal(issue,'');
 assert.deepEqual(takes.map(t=>t.duration),[5,8,7,8,7,5]);
 assert.deepEqual(takes.map(t=>t.start),[0,5,13,20,28,35]);
 assert.deepEqual(takes.map(t=>t.prompt),data.source.shots.flatMap(s=>s.grokPrompts));
 assert.equal(takes[1].first,'IMG02');
 assert.ok(takes.every(t=>t.authored&&text.split(t.prompt).length===2));
 assert.ok(text.includes(data.copy)&&text.includes('禁止打开抽屉')&&text.includes('P1  已确认')&&!text.includes('无关参数'));
 assert.deepEqual(data,before);
});
test('Agent handles older shots, changed narration and removed attachments without stale instructions',()=>{
 const data=sample();
 delete data.source.shots[1].grokPrompts;
 data.copy='Changes to the copy are reflected across the full timeline.';
 const result=agentPlan(data);
 assert.ok(!result.text.includes('Fourth.')&&result.edited);
 assert.equal(result.takes.map(t=>t.text).join(' ').trim(),data.copy);
 assert.equal(result.takes.filter(t=>!t.authored).length,4);
 assert.match(result.takes[3].prompt,/原图平移1.*\n.*15–23/);
 assert.match(agentPlan({...sample(),photos:photos.slice(0,1)}).issue,/IMG02/);
});
test('Agent photo-only plans cover every selected duration without leaking an old board',()=>{
 for(const seconds of [30,40,50]){
  const {text,takes,total}=agentPlan({photos,seconds,copy:'短句。',title:'独立文案'});
  assert.equal(total,seconds);
  assert.equal(takes.at(-1).start+takes.at(-1).duration,seconds);
  assert.ok(takes.every(t=>t.duration>0&&t.duration<=10&&t.first&&t.prompt.includes('9:16')));
  assert.ok(!text.includes('原稿0')&&text.includes('原图运镜'));
 }
});
test('An explicit move list is scoped to individual takes, without guessing when timings differ',()=>{
 const data=sample(),shot=data.source.shots[1];
 delete shot.grokPrompts;
 shot.visual='光线：柔和；运镜：按8秒、7秒、8秒、7秒依次完成镜面推近、灯泡平移、桌面下移及整体拉远，平稳衔接。';
 const {takes}=agentPlan(data);
 assert.match(takes[2].prompt,/本段仅执行「灯泡平移」/);
 assert.match(takes[4].prompt,/本段仅执行「整体拉远」/);
 shot.visual=shot.visual.replace('按8秒','按9秒');
 assert.ok(!agentPlan(data).takes[2].prompt.includes('本段仅执行'));
});
