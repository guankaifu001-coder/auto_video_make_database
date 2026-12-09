const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const valueLabels={text:'文案 / 卖点',tier:'分级',audience:'目标人群',buying_point:'买点',evidence:'证据',present:'是否有明确 CTA',start:'起点 / 秒',end:'终点 / 秒',action:'动作',goal:'引导目标',at:'时间 / 秒',note:'说明',type:'类型'};
const text=value=>value==null||value===''?'未提供':Array.isArray(value)?value.length?value.map((v,i)=>`第${i+1}项：\n${text(v)}`).join('\n\n'):'未出现（空列表）':typeof value==='object'?Object.entries(value).map(([k,v])=>`${valueLabels[k]||k}：${text(v)}`).join('\n'):typeof value==='boolean'?value?'是':'否':String(value);
const row=(label,value)=>`<div class="asset-detail-row"><dt>${esc(label)}</dt><dd>${esc(text(value))}</dd></div>`;
const labels={label:'原片段标记',name:'镜头主题',start:'起点 / 秒',end:'终点 / 秒',text_en:'原语言原文',text_zh:'中文翻译',visual:'画面与动作',hook_type:'钩子类型',display_type:'展示方式',selling_point:'原片卖点',selling_point_tier:'卖点分级',audience:'目标人群（分析判断）',buying_point:'买点（分析判断）',evidence:'证据',method:'镜头方法',reason:'分析理由'};
export function assetDetailData(a,state={}){
 const current=state.analyses?.[a.sourceId];
 const record=state.analysisRecords?.[a.analysisRef]||((!a.analysisRev||current?.rev===a.analysisRev)?current:null)||{};
 const source=a.sourceSnapshot||record.sourceSnapshot||[...state.sources||[],...state.referenceSources||[]].find(s=>s.id===a.sourceId)||{};
 const segment=record.segments?.find(s=>(s.key||s.segmentKey)===(a.segmentKey||a.key));
 const index=segment?record.segments.indexOf(segment):Number(String(a.segmentKey||a.key||'').match(/:(\d+)$/)?.[1]);
 const original=a.originalSegment||record.originalStructured?.segments?.[index]||{};
 return {record,source,original};
}
export function renderAssetDetails(a,state={}){
 const {record,source,original}=assetDetailData(a,state),global=record.originalStructured||{};
 const fields={...original,label:a.sourceLabel||original.label||a.kind,name:a.title,start:a.start??original.start,end:a.end??original.end,
  text_en:a.text??original.text_en??'',text_zh:a.translation??original.text_zh??'',visual:a.visual??original.visual??'',hook_type:a.kind==='H'?(a.tag||original.hook_type):original.hook_type||'无',
  display_type:a.displayType||original.display_type||'',selling_point:a.sellingPoint||original.selling_point||'',selling_point_tier:a.level||original.selling_point_tier||'未分级',
  audience:a.audience||original.audience||'',buying_point:a.buyingPoint||original.buying_point||'',evidence:a.evidence||original.evidence||'',method:a.method||original.method||'',reason:a.reason||original.reason||''};
 const own=a.origin==='own';
 const rows=Object.entries(fields).map(([key,value])=>row(own&&key==='text_en'?'我方原创文案':labels[key]||key,value)).join('');
 const metadata=[['来源身份',own?'我方原创构想；不是原片观察':source.title||a.sourceId||'待核对'],['来源视频',source.url||''],['品类',record.category||global.category||a.categoryKey||''],['参考产品',record.product||global.product||''],['脚本类型',record.scriptType||global.script_type||''],['原片语言',record.language||global.language||''],['原片实际时长 / 秒',source.duration??global.duration_seconds],['原片片段范围',a.ranges],['全局视听 DNA',record.dna||global.dna||''],['不确定项 / 特殊要求',record.notes||global.notes||'']];
 if(a.crossCategoryReference)metadata.push(['跨品类参考',a.referenceCategory+'：仅借鉴表达方式，我方事实仍以当前商品资料为准']);
 if(a.adaptedText||a.adaptedVisual)metadata.push(['历史我方适配文案（需核对当前商品）',a.adaptedText],['历史我方画面与要求（需核对当前商品）',a.adaptedVisual]);
 if(own)metadata.push(['创作所依据的我方产品',a.createdForProduct?.name],['我方 ASIN / 站点',a.createdForProduct?[a.createdForProduct.asin,a.createdForProduct.market].filter(Boolean).join(' / '):''],['产品依据编号',a.factId]);
 if(!own){metadata.push(['原片钩子汇总',global.hooks],['原片卖点汇总',global.selling_points],['原片收尾 / CTA',global.cta],['原片剪辑点',global.edit_plan]);}
 const known=new Set(['product','category','script_type','language','duration_seconds','dna','segments','hooks','selling_points','cta','edit_plan','notes']);
 for(const [key,value]of Object.entries(global))if(!known.has(key))metadata.push(['其他解析字段 · '+key,value]);
 return `<dl class="asset-details">${rows}${metadata.map(([k,v])=>row(k,v)).join('')}</dl>`;
}
export function renderAssetSummary(a,state={}){
 return `<div class="cb-scene"><b>画面展示</b><p>${esc(a.visual||'待补充画面描述')}</p></div><details class="asset-full-details"><summary>详情</summary>${renderAssetDetails(a,state)}</details>`;
}
