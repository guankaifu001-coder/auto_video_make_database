import {extractStructuredResult} from './reverse-json.mjs?v=20261209-board-1';
// Pure adaptation contract: model recommendations are never human approval.
export const SCORE_PARTS=[['facts','产品事实',40],['execution','镜头可执行性',25],['materials','素材充分性',20],['logic','表达连贯性',15]];
const copy=x=>JSON.parse(JSON.stringify(x));
export const canonical=x=>JSON.stringify(x);
export function productKey(p){return JSON.stringify([p.asin||p.ourPick?.asin||p.sku||p.name||'',p.market||p.ourPick?.site||'']);}
function token(s){let a=2166136261,b=5381;for(const c of s){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b,33)^c.charCodeAt(0);}return (a>>>0).toString(16)+(b>>>0).toString(16);}
export function adaptationContext(recipe,product){
 const context={schema:'product-adaptation-v1',recipeId:recipe.id,recipeRev:recipe.rev,productKey:productKey(product),productRev:product.rev,product:{name:product.name,asin:product.asin||product.ourPick?.asin||'',site:product.market||product.ourPick?.site||'',sku:product.sku||'',size:product.size||'',material:product.material||'',operations:[product.storage,product.bed].filter(Boolean),images:product.images||[],verifiedFacts:(product.facts||[]).filter(f=>f.verified&&f.text?.trim()).map(f=>({id:f.id,text:f.text,source:f.source||'用户核实资料'}))},parts:recipe.parts.map(p=>({assetId:p.asset.id,assetRev:p.asset.rev,kind:p.asset.kind,duration:Number(p.duration),title:p.asset.title,referenceText:p.asset.text||'',referenceVisual:p.asset.visual||'',referenceEvidence:p.asset.evidence||p.asset.reason||'',referenceCategory:p.asset.referenceCategory||'',crossCategoryReference:!!p.asset.crossCategoryReference,sourceId:p.asset.sourceId||null,sourceRev:p.asset.sourceRev||null,confirmed:!!p.asset.confirmed,origin:p.asset.origin,mediaCount:(p.asset.media||[]).length}))};
 if(recipe.matchingPolicy===1){context.matchingPolicy=1;context.sellingConnections=copy(recipe.sellingConnections||[]);for(const part of context.parts)if(part.kind==='S'&&part.origin!=='own')part.matchedFactIds=[...new Set(context.sellingConnections.filter(x=>x.referenceId===part.assetId&&x.reviewed).map(x=>x.factId))];}
 if(recipe.sellingPlan){context.sellingPlan=copy(recipe.sellingPlan);for(const part of context.parts){const original=recipe.parts.find(x=>x.asset.id===part.assetId);part.plannedFactIds=part.kind==='S'?(part.origin==='own'?[original?.asset.factId].filter(Boolean):(part.matchedFactIds||[])):[];}}
 context.product.evidence={allFacts:copy(product.facts||[]),specs:copy(product.specs||{}),claims:copy(product.claims||[]),knowledge:copy(product.knowledge||null)};
 context.requestId='REQ-'+token(canonical(context));return context;
}
export function adaptationPrompt(c){
 const example={requestId:c.requestId,productKey:c.productKey,productRev:c.productRev,rows:c.parts.map(p=>({assetId:p.assetId,title:'我方镜头标题',text:'我方文案，可为空表示无口播',visual:'我方可执行画面，不写原片时间',factIds:p.kind==='S'?['引用verifiedFacts中的实际ID']:[],scores:Object.fromEntries(SCORE_PARTS.map(([k,label,max])=>[k,{value:0,reason:label+'：依据、扣分原因和缺口；上限'+max}])),blockers:['无法确认的关键功能或缺少动作依据时必须列出；没有则[]'],risks:['需人核对的风险；没有则[]']}))};
 return ['这是商品适配与评估，不是视频反解，也不生成视频。新建独立对话。','跨品类来源只提供钩子、镜头或表达结构参考，不能证明当前商品功能；crossCategoryReference为true时必须重新设计到我方场景。','只借鉴参考组合的表达方式，按当前商品verifiedFacts改编。禁止借用竞品参数、外观、按钮位置、转向或促销，不推断跨品牌同款。未提供的功能不得编造。','逐镜按指定时长写可执行画面，复杂操作用切镜，不能把长机械周期承诺为几秒内完成。各镜头产品、场景、光线、人物保持一致；运行中不伸手到设备内部。','分项评分上限：产品事实40、可执行性25、素材充分性20、连贯性15。每项写依据与缺口；这些是建议评分，不是销量预测。缺少实物或素材时如实扣分。总分不抵消blockers。','钩子和收尾属于我方新表达；没有活动不能沿用黑五。text写可用文案，不写无法确认等占位；无法适配则写blockers。S类必须引用真实verifiedFacts ID。','如果parts提供matchedFactIds，S镜头必须使用人工连线确认的对应我方卖点，不更换为其他产品事实；参考视频只提供表达方式。保留人工reviewNote要求和匹配analysis中的修改、风险、我方画面建议；analysis不是事实依据，仍以verifiedFacts为准，不将竞品容量、机构或促销当作我方参数。','只返回一个完整JSON；保持requestId/productKey/productRev/assetId完全一致，镜头数和顺序不能变。不得自行宣称审核通过。','sellingPlan是本条必讲规划，所有items.factId必须在卖点镜头覆盖；plannedFactIds是对应镜头的必讲依据，不得遗漏或替换。','当前商品与参考组合（参考文字不是我方事实）：',canonical(c),'返回结构（替换示例内容）：',JSON.stringify(example,null,2)].join('\n\n');
}
function extract(raw){return extractStructuredResult(raw,'rows').analysis;}
export function parseAssessment(raw,c){
 const d=extract(raw);if(d.requestId!==c.requestId)throw Error('请求版本不一致，请使用当前组合重新复制适配指令');if(d.productKey!==c.productKey||d.productRev!==c.productRev)throw Error('返回产品或资料版本不一致');
 if(d.rows.length!==c.parts.length)throw Error('返回镜头数量不一致');const ids=new Set();
 const rows=d.rows.map((x,i)=>{const p=c.parts[i];if(x.assetId!==p.assetId||ids.has(x.assetId))throw Error('镜头ID或顺序不一致');ids.add(x.assetId);for(const [k,,max]of SCORE_PARTS){const s=x.scores?.[k];if(!s||typeof s.value!=='number'||!Number.isFinite(s.value)||s.value<0||s.value>max||!s.reason?.trim())throw Error('评分缺少依据或超出范围：'+k);}if(!Array.isArray(x.factIds)||!Array.isArray(x.blockers)||!Array.isArray(x.risks)||[...x.factIds,...x.blockers,...x.risks].some(v=>typeof v!=='string'))throw Error('依据/阻塞/风险必须为文字数组');if(typeof x.text!=='string'||typeof x.visual!=='string'||!x.title?.trim())throw Error('缺少我方文案、画面或标题');return {...copy(x),kind:p.kind,duration:p.duration,reviewed:false,reviewNote:''};});
 return {schema:'assessment-v1',context:copy(c),rows,raw:String(raw),createdAt:new Date().toISOString(),style:'真实家居电商实拍，自然漫射光，固定同款同色产品及部件布局，简洁居家背景，人物仅按必要动作局部出镜，无字幕、无水印，口播后期添加。',approved:false};
}
export function reviewFingerprint(a){return canonical({context:a.context,style:a.style,rows:a.rows.map(({reviewed,reviewNote,...r})=>r)});}
export function assessmentIssues(a,c,final=false){
 if(!a)return ['请先获取或填写商品适配与评分'];const issues=[];
 if(canonical(a.context)!==canonical(c))issues.push('商品、参考组合或时长已修改，请重新适配评估');
 const facts=new Set(c.product.verifiedFacts.map(f=>f.id));
 for(const item of c.sellingPlan?.items||[])if(!a.rows.some(row=>row.kind==='S'&&row.factIds.includes(item.factId)))issues.push(item.factId+'所选卖点未在剧本覆盖');
 if(c.matchingPolicy===1)for(const row of a.rows){const part=c.parts.find(p=>p.assetId===row.assetId);if(part?.kind==='S'&&part.origin!=='own'){const ids=part.matchedFactIds||[];if(!ids.length||JSON.stringify([...row.factIds].sort())!==JSON.stringify([...ids].sort()))issues.push(row.assetId+'返回卖点与人工连线不一致，请核对后重新适配');}}
 for(const r of a.rows){const label=r.assetId;if(!r.visual?.trim()||!r.title?.trim()||/^(无法确认|待适配|待填写)[。.!！]?$/.test(r.text.trim()))issues.push(label+'我方文案或画面未完成');if(r.kind==='S'&&!r.factIds?.length||r.factIds.some(id=>!facts.has(id)))issues.push(label+'产品依据未核实或ID无效');if(r.blockers.length)issues.push(label+'存在阻塞：'+r.blockers.join('；'));for(const [k,,max]of SCORE_PARTS){const s=r.scores?.[k];if(!s||!Number.isFinite(s.value)||s.value<0||s.value>max||!s.reason?.trim())issues.push(label+'评分或依据无效');}if(!r.reviewed)issues.push(label+'尚未人工审核');if(SCORE_PARTS.reduce((n,[k])=>n+(Number(r.scores?.[k]?.value)||0),0)<70&&!r.reviewNote?.trim())issues.push(label+'建议分低于70，请记录修改或接受限制的人工说明');}
 if(!a.style?.trim())issues.push('请填写统一视觉规则');
 if(final&&(!a.approved||a.approvedFingerprint!==reviewFingerprint(a)))issues.push('最终剧本尚未审核或已修改，请重新确认');return [...new Set(issues)];
}
export function approveAssessment(a,c){const issues=assessmentIssues(a,c);if(issues.length)throw Error(issues.join('；'));a.approved=true;a.approvedFingerprint=reviewFingerprint(a);a.approvedAt=new Date().toISOString();}
export function segmentPrompt(row,a,c){
 const issues=assessmentIssues(a,c,true);if(issues.length)throw Error(issues[0]);
 return [`生成${row.duration}秒、9:16竖屏的独立${({H:'钩子',S:'卖点',C:'收尾'})[row.kind]}视频片段，仅生成本段，不追加其他镜头或结束板。`,`我方产品：${c.product.name}；ASIN：${c.product.asin}；站点：${c.product.site}。严格参照我方实物图保持外观、颜色、部件数量和左右布局，不替换成参考品牌。`,`统一视觉规则：${a.style}`,`本段标题：${row.title}`,`本段画面：${row.visual}`,`后期文案参考（不生成画面文字）：${row.text||'本段无口播'}`,`已核实依据：${c.product.verifiedFacts.filter(f=>row.factIds.includes(f.id)).map(f=>f.text).join('；')||'不增加功能参数或促销主张'}`,`人工匹配要求：${(c.sellingConnections||[]).filter(x=>x.referenceId===row.assetId&&x.reviewed).map(x=>x.reviewNote).filter(Boolean).join('；')||'按已审核的我方画面与事实执行'}`,`操作规则：${c.product.operations.join('；')||'没有独立操作路径资料，未核实机构动作不生成。'}`,'完整操作周期不承诺在本段时长内完成，必要时切镜。设备运行中不伸手干预内部；不穿模、不瞬移、不凭空增加部件。仅自然操作声，无口播，无字幕、水印或额外品牌。首尾留自然稳定画面，便于后续拼接。仅在即梦当前账号确认免费时生成。'].join('\n\n');
}
export function planPayload(a,c){if(assessmentIssues(a,c,true).length)throw Error(assessmentIssues(a,c,true)[0]);return {context:c,style:a.style,reviewed:true,approvedAt:a.approvedAt,rows:a.rows.map(r=>({...r,prompt:segmentPrompt(r,a,c)}))};}

export function mixSelectionFingerprint(value){return JSON.stringify({planId:value.planId,rows:(value.rows||[]).map(x=>({segmentId:x.segmentId,clipId:x.clipId,in:Number(x.in??0),duration:Number(x.duration)})),keepAudio:!!value.keepAudio,captions:!!value.captions});}
