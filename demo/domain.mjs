import {assetDuration,totalDuration,roundSeconds} from './duration.mjs?v=20261209-duration-1';
export const clone = value => JSON.parse(JSON.stringify(value));
export const uid = () => (globalThis.crypto && typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
export function selectedProductContext(row,fields){return Object.fromEntries([...new Set(fields)].filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));}
export function productVideoSlots(row,selected=[1,2,3]){return [1,2,3].map(i=>({id:`V0${i}`,slot:i,productId:row['商品ID'],title:row['商品名称'],url:row[`成交金额最高视频${i}`]||'',enabled:selected.includes(i)&&!!row[`成交金额最高视频${i}`],sourceKind:'mcp',duration:null,stats:{date:row['统计时间'],gmv:row['成交金额'],sales:row['销量'],videoGmv:row['视频成交'],site:row['国家站点']}}));}
export function validateSegment(segment, source) {
  const issues = [];
  if (!source || !Number.isFinite(Number(source.duration)) || Number(source.duration) <= 0) issues.push('请先核对原片实际时长');
  const start = Number(segment.start), end = Number(segment.end);
  if (segment.start === '' || segment.end === '' || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) issues.push('片段起止时间无效');
  if (source?.duration > 0 && end > source.duration) issues.push('片段超出原片时长');
  if (!segment.title?.trim()) issues.push('片段标题不能为空');
  if (!['H','S','C'].includes(segment.kind)) issues.push('请选择钩子、卖点或收尾');
  return issues;
}
export function createRecipe(selection, library, product) {
  const ids = [selection.hook, ...(selection.selling || []), selection.cta];
  if (!selection.hook || !selection.cta || !selection.selling?.length) throw new Error('请选择1个钩子、至少1个卖点和1个收尾');
  if (new Set(ids).size !== ids.length) throw new Error('同一素材不能在配方中重复');
  const assets = ids.map(id => library.find(a=>a.id===id));
  if (assets.some(a=>!a)) throw new Error('部分素材已不存在');
  if (assets[0].kind!=='H' || assets.at(-1).kind!=='C' || assets.slice(1,-1).some(a=>a.kind!=='S')) throw new Error('钩子、卖点、收尾类型不匹配');
  const times=assets.map(assetDuration);
  return {id:uid(),name:selection.name||'新脚本',rev:1,productRev:product.rev,productSnapshot:clone(product),createdAt:new Date().toISOString(),parts:assets.map((asset,i)=>({asset:clone(asset),duration:times[i]})),checks:[],integrated:null};
}
export function recipeIssues(recipe, library, product, sources) {
  if(!recipe) return ['尚未选择脚本'];
  const issues=[];
  if(product.requiresContextReview)issues.push('旧版产品资料可能沿用其他产品字段，请重选当前产品或核对后保存产品资料');
  if(recipe.integrated&&recipe.integrated.generationPolicy!==2)issues.push('旧版整合稿可能混入参考原文或其他产品内容，请重新适配并整合');
  if(recipe.productRev!==product.rev) issues.push('产品资料已更新，请同步版本并重新检查');
  if(!Number.isFinite(totalDuration(recipe.parts))||totalDuration(recipe.parts)<=0) issues.push('总时长必须为有效正数');
  if(recipe.parts.some(p=>!Number.isFinite(Number(p.duration))||Number(p.duration)<=0)) issues.push('每段时长必须大于0');
  if(new Set(recipe.parts.map(p=>p.asset.id)).size!==recipe.parts.length) issues.push('素材重复');
  if(recipe.parts[0]?.asset.kind!=='H'||recipe.parts.at(-1)?.asset.kind!=='C'||!recipe.parts.some(p=>p.asset.kind==='S')) issues.push('需以钩子开场、卖点展开、收尾结束');
  for(const {asset:a} of recipe.parts){
    const latest=library.find(x=>x.id===a.id);
    if(!latest||latest.rev!==a.rev) issues.push(`${a.id}素材已更新或失效`);
    if(a.origin==='demo') issues.push(`${a.id}为演示素材，尚非真实反解`);
    if(!a.confirmed) issues.push(`${a.id}来源待校对`);
    if(a.adaptationProductKey&&a.adaptationProductKey!==adaptationProductKey(product))issues.push(`${a.id}适配属于其他产品，请重新改编`);
    if(!a.adapted || !a.adaptedText?.trim() || !a.adaptedVisual?.trim() || /^(?:无法确认|未确认|听不清|待填写|待适配)[。！.!]?$/u.test(a.adaptedText.trim())) issues.push(`${a.id}尚未完成我方产品适配`);
    if(a.sourceId){const source=sources.find(s=>s.id===a.sourceId);if(!source||source.rev!==a.sourceRev) issues.push(`${a.id}来源视频已更换`);else if(a.origin!=='demo' && (a.ranges||[{start:a.start,end:a.end}]).some(range=>validateSegment({...a,...range},source).length))issues.push(`${a.id}来源片段时间待核对`);}
    if(a.kind==='S'&&!product.facts.some(f=>f.id===a.factId&&f.verified&&f.text?.trim())) issues.push(`${a.id}关联的产品卖点未核实`);
  }
  return [...new Set(issues)];
}
export function shotMediaStatus(shot){
  const media=(shot.media||[]).filter(item=>item&&item.fileKey);
  if(media.length) return {status:'可混剪（我方素材）',need:''};
  if(shot.origin==='reverse'){
    if(shot.kind==='H') return {status:'需替换',need:'我方开场实拍：钩子场景/痛点画面'};
    if(shot.kind==='C') return {status:'需替换',need:'我方产品定格与收尾画面'};
    return {status:'需替换',need:'我方功能演示或生成图（对应画面描述）'};
  }
  if(shot.sourceId) return {status:'来源片段待核对',need:'确认授权，或改拍为我方素材'};
  return {status:'仅文字',need:'补画面：实拍或生成图'};
}
export function scriptPrompt(shots, product) {
  return `生成${roundSeconds(Number(shots.at(-1)?.end||0)-Number(shots[0]?.start||0))}秒、9:16竖屏产品电商实拍风格视频。\n产品：${product.name}。尺寸参考：${product.size||'未提供，不编造'}。材质与结构：${product.material||'未提供，以当前产品图和核实资料为准'}。以我方实物图固定外观、部件数量和左右布局。\n\n产品机构固定：\n${[product.storage,product.bed].filter(Boolean).join('；')||'尚未提供独立机构规则；仅呈现经我方资料及实物核对的动作，未确认的转向、按钮位置、开合路径不生成。'}\n\n分镜脚本（允许切镜，时间为成片编排，不代表实际操作耗时）：\n${shots.map(s=>`${s.start}–${s.end}秒｜${s.title}\n画面：${s.visual}\n后期文案参考：${s.text}`).join('\n\n')}\n\n全片产品颜色、部件数量、纹理和左右布局保持一致。机械动作遵循真实运动路径，部件不穿模、不悬空、不瞬移。复杂动作使用衔接剪辑，不将完整操作过程强行加速塞入短镜头。运行中的设备内部不伸手操作，功能演示遵循产品说明。无画面字幕、logo或水印。生成自然环境声与操作声，口播后期添加。镜头之间保持当前产品操作状态连续，最后完整产品定格。`;
}
export function scriptVoiceover(shots){return shots.map(s=>s.text).join('\n');}
export function buildScript(recipe, product=recipe.productSnapshot) {
  let time=0;
  const shots=recipe.parts.map(({asset:a,duration})=>{const start=roundSeconds(time);time+=Number(duration);const usable=a.adapted&&a.adaptedText?.trim()&&a.adaptedVisual?.trim()&&(!a.adaptationProductKey||a.adaptationProductKey===adaptationProductKey(product))&&!/^(?:无法确认|未确认|听不清|待填写|待适配)[。！.!]?$/u.test(a.adaptedText.trim());return {assetId:a.id,assetRev:a.rev,sourceId:a.sourceId,origin:a.origin||'',media:clone(a.media||[]),start,end:roundSeconds(time),title:usable?(a.adaptedTitle||a.title):`${a.id} 待我方适配`,adaptationReady:!!usable,kind:a.kind,tag:a.tag||'',text:usable?a.adaptedText:'',visual:usable?a.adaptedVisual:'',sourceStart:a.start,sourceEnd:a.end,sourceRanges:clone(a.ranges||[{start:a.start,end:a.end}]),sourceShots:clone(a.source_shots||[])};});
  const ready=shots.every(s=>s.adaptationReady);return {generationPolicy:2,status:ready?'adapted_draft':'needs_adaptation',shots,prompt:ready?scriptPrompt(shots,product):'【待适配草稿，不能用于视频生成】\n'+shots.filter(s=>!s.adaptationReady).map(s=>`${s.assetId}：请填写并确认当前产品的文案及画面，再重新整合。`).join('\n'),voiceover:ready?scriptVoiceover(shots):'',method:'rule_template_with_manual_edit',recipeRev:recipe.rev,productRev:recipe.productRev};
}
export function combinationPreview(hooks,groups,ctas,limit=20){
  const result=[],seen=new Set();
  for(const hook of new Set(hooks))for(const selling of groups)for(const cta of new Set(ctas)){if(!selling.length)continue;const key=JSON.stringify([hook,selling,cta]);if(seen.has(key))continue;seen.add(key);result.push({hook,selling:[...selling],cta});if(result.length>=Math.min(20,limit))return result;}
  return result;
}
export function touchRecipe(recipe){recipe.rev++;recipe.checks=[];recipe.integrated=null;}
export const REVIEW_ITEMS=['钩子承诺与后文卖点呼应，已逐镜头对照来源','我方产品外观、左右布局、转轴与机械动作准确','卖点证据充分，促销与认证等主张均有依据','时间连续且与当前剧本总时长一致，关键动作和口播有足够时间','场景、人物、产品状态及收尾衔接已人工检查'];

export function adaptationProductKey(product){return JSON.stringify([product.asin||product.ourPick?.asin||product.sku||product.name||'',product.market||product.ourPick?.site||'']);}
export function migrateAdaptationPolicy(state){
 if(state.adaptationPolicy===2)return;
 for(const a of state.library||[])if(a.adapted&&a.origin!=='demo'&&!a.adaptationProductKey){a.adapted=false;a.rev=(a.rev||0)+1;}
 for(const r of state.recipes||[]){r.checks=[];if(r.returnedVideo)r.returnedVideo.reviewed=false;}
 state.adaptationPolicy=2;
}
