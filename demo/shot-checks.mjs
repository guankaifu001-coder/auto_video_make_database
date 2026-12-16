// Review is recomputed on the editable script, including after a manual change.
export const stillRule='只用所选原图，保持画面已有背景、主体和部件静止。只做原图裁切、推近、拉远、平移和剪辑。不可新增人物、猫、道具或未见视角。标题、口播及画面均不演示机构运行、打开抽屉或内部结构。';
function measures(text){
 const tokens=String(text).matchAll(/(\d+(?:[.,]\d+)?)\s*[-‐‑]?\s*(litres?|liters?|litros?|litern?|ml|kg|mm|cm|l|w|毫升|升|公斤|千克|毫米|厘米|瓦)(?![a-z])/giu);
 const map={升:'l',毫升:'ml',公斤:'kg',千克:'kg',厘米:'cm',毫米:'mm',瓦:'w'};
 return Array.from(tokens,m=>{
  const unit=m[2].toLowerCase();
  return Number(m[1].replace(',','.'))+(map[unit]||(/^lit/.test(unit)?'l':unit));
 });
}
function movingParts(text){
 return text.split(/[，,。；;！!\n]/).some(clause=>{
  const action=/(?:抽屉|滚筒|盖板|舱门|机盖|托盘).{0,16}(?:拉出|旋转|转动|抽出|打开|弹出|复位|开启|掀开)|(?:拉出|抽出|打开|旋转|掀开).{0,6}(?:抽屉|滚筒|盖板|舱门|机盖|托盘)|露出内部|\b(?:pull|slide|take) (?:it|the drawer) out\b|\bopen (?:the |this )?drawer\b/i.exec(clause);
  return action&&!/(?:不|勿|无|禁|避免|不能|没有|不得|don't|do not|never).{0,10}$/i.test(clause.slice(0,action.index));
 });
}
export function shotChecks(shots,context){
 const issues=[],still=context.visualMode==='still';
 for(const [i,shot] of shots.entries()){
  const evidence=context.product.facts.filter(f=>shot.factIds?.includes(f.id)).map(f=>f.text).join(' ');
  const label='镜头 '+(i+1)+' · ';
  const text=[shot.title,shot.text,shot.visual].join('，');
  const allowed=new Set(measures(evidence));
  const extra=[...new Set(measures(text).filter(q=>!allowed.has(q)))];
  if(extra.length)issues.push(label+'参数超出本镜勾选依据 '+extra.join('、'));
  if(still&&movingParts(text))issues.push(label+'原图运镜模式中出现部件操作，请检查标题、口播和画面');
  if(context.adaptationVersion===2){
   if(!String(shot.emotion||'').trim())issues.push(label+'请补充情绪设计');
   const missing=['场景','主体','动作','构图','光线','运镜'].filter(k=>!new RegExp(k+'\\s*[:：]\\s*[^；;\\s]').test(shot.visual));
   if(missing.length)issues.push(label+'画面缺少'+missing.join('、'));
  }
 }
 return issues;
}
