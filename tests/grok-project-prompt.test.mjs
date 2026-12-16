import assert from 'node:assert/strict';
import test from 'node:test';
import {projectInfo,projectPrompt} from '../demo/grok-project-prompt.mjs';

const durations=[4,2,2,2,2,3,2,3,3,2,2,2,4,3,4];
const frames=[3,7,1,1,1,5,1,1,5,1,6,1,1,4,2];
const takes=durations.map((duration,i)=>({
 id:'G'+String(i+1).padStart(2,'0'),duration,first:'IMG0'+frames[i]
}));
const fileName='JUMMICO90L_B0FSLC1BSP_UK_40秒_GrokImagine';
const live=projectInfo({fileName,takes,fileCount:40});
const saved=projectInfo({fileName,takeCount:15,fileCount:40,refill:{
 takes:takes.map(({id,duration,first})=>({id,duration,image:first}))
}});

test('the same saved folder gives the same project prompt in production and in the library',()=>{
 assert.equal(saved.total,40);
 assert.equal(saved.count,15);
 assert.match(saved.warning,/8 段使用 IMG01/);
 assert.deepEqual(saved.frequent[1],['G03','G04','G05','G07','G08','G10','G12','G13']);
 for(const mode of ['first','rest','check','all']){
  const text=projectPrompt(saved,mode);
  assert.equal(projectPrompt(live,mode),text);
  assert.ok(text.includes(fileName));
  for(const row of takes)assert.ok(text.includes(row.id+' '+row.duration+'秒 '+row.first));
  assert.match(text,/脚本\/01_分段与回填说明.txt/);
  assert.match(text,/G01.jpg 配 G01.txt/);
 }
});

test('trial makes only one segment, check mode never requests media, all uses the exact count',()=>{
 const trial=projectPrompt(saved);
 assert.match(trial,/^本轮仅试做 G01/);
 assert.match(trial,/不要声称已保存到我的电脑/);
 assert.match(trial,/若不能直接生成/);
 const check=projectPrompt(saved,'check');
 assert.match(check,/^本轮只检查配图.*不调用生成工具/);
 assert.match(check,/只返回核对表/);
 assert.doesNotMatch(check,/执行本轮|下载入口|重新生成|请按顺序制作|试做 G01/);
 assert.match(projectPrompt(saved,'all'),/^请按顺序制作 G01–G15.*跳过/);
});

test('resume excludes every previous segment and handles the last segment',()=>{
 assert.match(projectPrompt(saved,'rest'),/^本轮只继续制作 G02–G15，跳过 G01 和/);
 assert.match(projectPrompt(saved,'rest',7),/^本轮只继续制作 G07–G15，跳过 G01–G06/);
 assert.match(projectPrompt(saved,'rest',15),/^本轮只继续制作 G15，跳过 G01–G14/);
 for(const start of [1,1.5,16,NaN])assert.throws(()=>projectPrompt(saved,'rest',start),/起始段/);
 assert.throws(()=>projectPrompt(saved,'unknown'),/制作范围/);
});

test('one segment and cancelled or malformed metadata cannot produce invented timings',()=>{
 const single=projectInfo({fileName:'A',takes:[{id:'G01',duration:5.5,first:'IMG04'}]});
 assert.equal(single.warning,'');
 assert.match(projectPrompt(single,'all'),/制作 G01 的独立视频/);
 assert.equal(single.total,5.5);
 assert.throws(()=>projectPrompt(single,'rest'),/起始段/);
 for(const rows of [[null],[{id:'G02',duration:6}],[{id:'G01',duration:0}],[]]){
  const info=projectInfo({takeCount:1,refill:{takes:rows}});
  assert.doesNotMatch(projectPrompt(info),/分段核对清单|成片目标/);
 }
 assert.throws(()=>projectInfo({takeCount:41}),/分段数量/);
});

test('old JPG and TXT pairs and storyboard-only exports request only files they have',()=>{
 const old=projectInfo({fileName:'old',takeCount:6,fileCount:12});
 assert.match(projectPrompt(old,'all'),/G01–G06/);
 assert.doesNotMatch(projectPrompt(old),/脚本\/|「商品图」|storyboard|分段核对清单/);
 for(const info of [projectInfo({takeCount:0}),projectInfo({agent:true,takes})]){
  assert.match(projectPrompt(info),/storyboard.txt/);
  assert.doesNotMatch(projectPrompt(info),/G01.jpg|脚本\//);
 }
});

test('a copied instruction omits local paths, extraneous free text and secret-like file names',()=>{
 for(const fileName of ['C:\\private\\upload','https://private.example','xai-'+'0'.repeat(28)]){
  const info=projectInfo({fileName,savedPath:'D:\\private',takes:[{id:'G01',duration:4,first:'C:\\invalid',text:'private'}]});
  assert.doesNotMatch(projectPrompt(info),/private|invalid|xai-/);
 }
});
