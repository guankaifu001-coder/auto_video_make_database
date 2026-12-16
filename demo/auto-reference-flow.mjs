import {recommendMatches,topicMatches,HIGH_SCORE} from './reference-match.mjs';
import {factForScript} from './storyboard-facts.mjs';
import {categoryLibrary} from './library-category.mjs?v=20261209-studio-1';
import {flowGraph,connectReferenceOrder,connectFlowInput} from './content-flow.mjs';
import {newCreation,approvalFingerprint} from './generation-package.mjs?v=20261211-segment-script-1';
export function autoReferenceFlow(s,{newVersion=false}={}){
 if(newVersion&&s.canvasCreation){
  const old=structuredClone(s.canvasCreation),candidate={...s,canvasCreation:{...newCreation(s.product),audience:old.audience,scenario:old.scenario,goal:old.goal,language:old.language,targetDuration:old.targetDuration,styleBrief:old.styleBrief,visualMode:old.visualMode,displayName:old.displayName,adaptationVersion:old.adaptationVersion,factSelections:old.factSelections, imageIds:old.imageIds||[]}};
  const result=autoReferenceFlow(candidate);if(result.status!=='ready')return result;
  const history=old.workflowDraftHistory||[];delete old.workflowDraftHistory;
  candidate.canvasCreation.workflowDraftHistory=[...history,old];s.canvasCreation=candidate.canvasCreation;return result;
 }
 const c=s.canvasCreation;if(!c||!s.product?.asin)return {status:'no_product'};
 // Never recreate wires behind the user's back after any draft exists.
 if(c.autoProposal||c.shots?.length||c.segmentMatches?.length||c.flowGraph?.inputLinks?.length||c.flowGraph?.bindings?.length)return {status:'preserved'};
 const sources=[...s.sources||[],...s.referenceSources||[]],enabled=new Set(sources.filter(x=>x.enabled!==false).map(x=>x.id));
 const chosen=new Set((s.candidatePicks||[]).map(x=>x.url));
 const refs=categoryLibrary(s.library||[],s.product,sources,s.analysisRecords||{}).filter(a=>a.origin!=='own'&&a.origin!=='demo'&&!a.superseded&&enabled.has(a.sourceId)&&(!chosen.size||chosen.has((sources.find(x=>x.id===a.sourceId)||a.sourceSnapshot)?.url)));
 const facts=(s.product.facts||[]).filter(f=>f.text?.trim()&&(!c.factIds.length||c.factIds.includes(f.id)));
 const candidateIds=facts.map(f=>f.id);
 const high=recommendMatches(facts,refs,c,[],20-['H','C'].filter(k=>refs.some(r=>r.kind===k)).length);
 const matches=high.length?high:topicMatches(facts,refs,c);
 if(!matches.length)return {status:'no_match'};
 const order=new Map(refs.map((r,i)=>[r.id,{source:sources.findIndex(src=>src.id===r.sourceId),start:Number(r.start)||0,i}]));
 matches.sort((a,b)=>{
  const x=order.get(a.referenceId),y=order.get(b.referenceId);
  return x.source-y.source||x.start-y.start||x.i-y.i;
 });
 const selectedSources=new Set(matches.map(m=>refs.find(a=>a.id===m.referenceId).sourceId));
 const boundary=kind=>refs.filter(a=>a.kind===kind&&selectedSources.has(a.sourceId)).sort((a,b)=>Number(!!b.confirmed)-Number(!!a.confirmed))[0];
 const hook=boundary('H'),end=boundary('C');
 const ids=[...new Set([hook?.id,...matches.map(m=>m.referenceId),end?.id].filter(Boolean))];
 c.factIds=[...new Set(matches.map(m=>m.factId))];if(!c.imageIds.length&&s.product.images?.length)c.imageIds=['IMG01'];c.referenceIds=ids;
 c.segmentMatches=ids.map(referenceId=>({referenceId,factIds:matches.filter(m=>m.referenceId===referenceId).map(m=>m.factId),imageIds:[...c.imageIds],note:matches.filter(m=>m.referenceId===referenceId).map(m=>m.factId+' '+m.reason).join(' ')||'仅借鉴叙事与构图，不新增产品主张。'}));
 const g=flowGraph(s);g.bindings=matches.map(({factId,referenceId})=>({factId,referenceId}));g.steps=['match','script','review','clips'];g.links=[{from:'match',to:'script'},{from:'script',to:'review'},{from:'review',to:'clips'}];
 for(let i=1;i<ids.length;i++)connectReferenceOrder(s,'ref:'+ids[i-1],'ref:'+ids[i]);connectFlowInput(s,'ref:'+ids.at(-1),'script');
 c.autoProposal={version:1,method:'多语言主题匹配，分数仅供参考',threshold:HIGH_SCORE,candidateIds,matches,createdAt:new Date().toISOString(),warnings:['请核对商品事实、参考解析和匹配；推荐不等于审核通过']};
 c.approvedHash=null;c.matchConfirmation=null;return {status:'ready',matches};
}
export function scriptDocument(s){
 const c=s.canvasCreation,shots=c.shots||[],facts=(s.product.facts||[]).filter(f=>c.factIds.includes(f.id)).map(f=>factForScript(f,c));let t=0;
 return ['# '+(c.displayName||s.product.name)+' · 完整视频脚本',`商品：${s.product.asin} / ${s.product.market||''}`,`状态：${c.approvedHash===approvalFingerprint(s)?'当前脚本已审阅':'待审阅，不可冒充审核成稿'}；语言：${c.language||'en-GB'}；9:16；${c.targetDuration ? "目标 "+c.targetDuration+" 秒":"自由时长"} · 当前合计 ${shots.reduce((n,r)=>n+Number(r.duration),0)} 秒`,shots.length?'以下为当前编辑脚本。':'尚未生成脚本：以下仅为匹配方案，须先运行产品替换 Agent。','## 我方产品事实',...facts.map(f=>`${f.id}：${f.text}（${f.verified?'已核实':'待核实'}）`),'## 产品图片',...(c.imageIds||[]).map(id=>id+'：'+s.product.images[Number(id.slice(3))-1]),'## 连续口播',shots.map(r=>r.text).filter(Boolean).join(' '),'## 统一风格',c.styleBrief||'按项目设定','## 镜头脚本',...shots.map(r=>{const start=t;t+=Number(r.duration);return `### ${r.id} · ${r.title} · ${start}–${t}秒\n情绪：${r.emotion||"未标注"}\n画面：${r.visual}\n独立视频提示词：9:16 竖屏，${r.duration}秒，${c.displayName||s.product.name}，配图 ${r.imageIds.join("、")}。统一风格：${c.styleBrief||"按产品原图"}。${r.visual}。保持产品原貌，不生成字幕、水印或未经核实的功能。\n口播/文案：${r.text||'无'}\n后期字幕：${r.text||'无'}\n我方卖点：${r.factIds.join('、')}\n产品图：${r.imageIds.join('、')}\n参考：${(r.referenceIds||[]).join('、')}\n待解决：${(r.blockers||[]).join('；')||'无'}`;}),'## 匹配与替换依据（仅参考，禁止作为我方事实）',...(c.segmentMatches||[]).map(row=>{const a=s.library.find(a=>a.id===row.referenceId),m=c.autoProposal?.matches.filter(m=>m.referenceId===row.referenceId)||[];return `${row.referenceId} · ${a?.title||''} · 原片${a?.start}–${a?.end}秒\n参考原文：${a?.text||a?.visual||''}\n我方替换：${row.factIds.map(id=>facts.find(f=>f.id===id)?.text||id).join('；')}\n匹配理由：${m.map(x=>x.reason+' / '+x.score+'分').join('；')||'开场/收尾结构参考'}\n修改要求：${row.note||''}`;}),'## 生成要求','上传上述我方图片作为视觉依据，保持同款同色与部件布局。仅借鉴参考镜头结构；不沿用参考品牌、参数、材质、促销或未核实功能。口播与字幕按脚本后期处理；生成后人工审片。'].join('\n\n');
}
