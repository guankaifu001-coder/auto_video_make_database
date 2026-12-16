// Display only. Never substitute a reference product's specifications into script evidence.
const cn=s=>/[\u4e00-\u9fff]/.test(s||'');
const brief=(s,n=22)=>s.length>n?s.slice(0,n)+'…':s;
const labels={vanity:'梳妆台',sofa:'沙发','litter-box':'猫砂盆',unknown:'参考视频'};
export const secondsLabel=n=>Number(Number(n).toFixed(2))+' 秒';
export function sceneSummary(ref){
 const scene=String(ref.visual||'').replace(/^画面可见[：:]/,'')
  .replace(/Removable & washable cushion covers/gi,'坐垫套可拆洗')
  .replace(/Multiple colou?rs/gi,'多种颜色');
 const summary=scene.split(/[。；]/).filter(t=>cn(t)&&!/[a-z]{3,}\s+[a-z]{3,}/i.test(t)).slice(0,2).join('。');
 return summary?brief(summary,100):cn(ref.translation)?brief(ref.translation,100):clipName(ref);
}
export function clipName(ref){
 const title=String(ref.title||'').replace(/^(开场钩子|结尾种草|CTA 收尾|收尾总结|痛点开场|开场|收尾)[：:]\s*/,'').replace(/（[^）]*[a-z][^）]*）/ig,'');
 if(cn(title)&&! /^(钩子|开场|信息\/卖点|卖点|收尾|结尾|镜头主题|参考片段)$/.test(title))return brief(title.replace(/的冒险钩子$/,'').replace(/CTA/g,'购买引导').replace(/App/gi,'手机应用'),24);
 const visual=ref.visual||'';
 for(const [pattern,name] of [
  [/挂钟.*水族缸/,'从客厅摆设摇向沙发'],[/整组L型沙发.*全貌/,'拉回全景，展示整组沙发'],
  [/贵妃位.*靠枕/,'展示贵妃位和靠枕'],[/按压坐垫/,'按压坐垫，展示回弹'],
  [/坐进L型转角/,'坐下伸腿，靠上沙发'],[/开箱|拆膜/,'开箱展示'],[/全景/,'展示产品全貌']
 ])if(pattern.test(visual))return name;
 const phrase=[visual,ref.translation,ref.sellingPoint].find(cn);
 return phrase?brief(phrase.replace(/^画面可见[：:]/,'').split(/[，。；]/)[0],18):({H:'开场镜头',S:'商品展示',C:'结尾镜头'}[ref.kind]);
}
export function videoLabel(src,type,refs){
 const title=String(src.title||'').trim(),match=re=>title.match(re)?.[1];
 const parts=[],brand=match(/\b(Hzuaneri|WOLTU|Vexla|PETKIT|Amicura)\b/i);
 let name=labels[type.id]||type.label||'参考视频';
 if(type.id==='vanity'||/vanity|dressing table|schminktisch|coiffeuse/i.test(title)){
  name=/sliding mirror/i.test(title)?'滑动镜梳妆台':/LED|beleuchtung|éclairage/i.test(title)?'带灯梳妆台':'梳妆台';
  const width=match(/(\d+)\s*cm/i),drawers=match(/(\d+)\s*(?:drawers?|tiroirs?|schubladen)/i),shelves=match(/(\d+)\s*(?:open )?(?:shelf|shelves)/i);
  if(width)parts.push(width+' 厘米');
  if(drawers)parts.push(drawers+' 个抽屉');
  if(shelves)parts.push(shelves+' 层置物架');
  if(/3-colou?r/i.test(title))parts.push('三色灯光');
  if(/plug|outlet|power strip|prise électrique|steckdose/i.test(title))parts.push('带插座');
  if(/hairdryer holder/i.test(title))parts.push('吹风机架');
  if(/verre trempé|gehärtetem glas/i.test(title))parts.push('钢化玻璃台面');
 }else if(type.id==='sofa'){
  const shape=match(/\b([LU])-shaped/i);
  name=(shape?shape.toUpperCase()+' 型':'')+(/modular|sectional/i.test(title)?'组合沙发':'沙发');
  if(/corduroy/i.test(title))parts.push('灯芯绒');
  if(/chenille/i.test(title))parts.push('雪尼尔');
  if(/chaise/i.test(title))parts.push('贵妃位');
  if(/mov[e]?able ottoman/i.test(title))parts.push('可移动脚凳');
 }else if(type.id==='litter-box'){
  name=/self.cleaning|selbstreinigende|automatic/i.test(title)?'自动清洁猫砂盆':'猫砂盆';
  const volume=match(/(\d+)L\b/i);
  if(volume)parts.push(volume+' 升');
  if(/app /i.test(title))parts.push('手机控制');
  if(/anti klemm/i.test(title))parts.push('防夹感应');
  if(/odou?r/i.test(title))parts.push('除臭');
 }
 if(cn(src.titleZh||src.titleCN))name=brief(src.titleZh||src.titleCN);
 else if(cn(title)&&title.length<32&&!/用户提供的/.test(title))name=title;
 const lead=refs.find(a=>a.kind==='H')||refs[0];
 const summary=parts.length?parts.slice(0,2).join('、'):clipName(lead);
 const short=[name,summary].filter(Boolean).join(' · ');
 const detail=[brand,name,...parts].filter(Boolean).join(' · ');
 return {name,short,detail,original:title};
}
export function conflictingScenes(type,list){
 const scenes=list.map(x=>x.ref.visual||'').join(' ');
 return type.id==='vanity'&&/沙发|贵妃榻/.test(scenes)&&!/梳妆台|化妆台|化妆镜/.test(scenes);
}
