import {referenceAnalysisPrompt} from './reverse-prompt.mjs?v=20261211-quote-compat-1';
import {extractAnalysisJson} from './reverse-json.mjs';
import {importReverseBatch} from './reverse-import.mjs';

export function promptForOne(item){
 return [
  '参考视频链接　'+item.url,
  '视频编号　'+item.videoId,
  referenceAnalysisPrompt(item),
  '请在返回的 JSON 顶层加上 "videoId": '+JSON.stringify(item.videoId)+'，保持为字符串。请只返回本条原片的完整反解结果。'
 ].join('\n\n');
}

export function grokLinkPrompt(item,file=false){
 if(!/^\d{10,25}$/.test(item.videoId))throw Error('参考视频编号无效');
 const url='https://live.kalowave.cn/video/'+item.videoId+'.mp4';
 return [file?'只读取随本次消息上传的 MP4 文件。':'请尝试直接读取这条 Kalodata 原片 '+url,
  '仅反解这条视频，不生成视频。请先确认能看到从开头到结尾的实际画面，不能只根据标题、封面或链接推测。若无法访问原片，返回空 segments 和失败原因。把屏幕文字写进 visual，无法听取声音时将 text_en 和 text_zh 留空。按真实画面划分，钩子和收尾都可缺省，每个卖点单列一段 B，evidence 必须写明时间和可见细节。',
  referenceAnalysisPrompt({url:file?'':url,title:''}).split('参考视频（标题仅为背景，不是证据）：').at(-1),
  '顶层必须原样加入 "videoId": '+JSON.stringify(item.videoId)+'，只返回一个 JSON。'].join('\n\n');
}
// Only the analysis of this exact original may cross products. Re-validate it
// against the new selection, leaving approvals, scenes and assets behind.
export function reusableReference(pick,project){
 const item=pick?.items?.[0],state=project?.state;
 if(!item||pick.items.length!==1||!state)return;
 const src=[...state.sources||[],...state.referenceSources||[]].find(r=>r.url===item.url);
 const analysis=src&&state.analyses?.[src.id];
 const record=src&&state.analysisRecords?.[src.id+':v'+src.rev+':a'+analysis?.rev];
 if(!analysis?.originalStructured?.segments?.length||record?.sourceSnapshot?.url&&record.sourceSnapshot.url!==item.url)return;
 const raw=JSON.stringify(analysis.originalStructured);
 return manualReference(pick,raw).items[0];
}
export function manualReference(payload,text){
 if(payload?.items?.length!==1)throw Error('请选择一条参考视频。');
 const item=payload.items[0],raw=text.trim();
 if(!raw)throw Error('请先粘贴模型返回的完整 JSON。');
 if(raw.includes('示例内容必须替换为真实观察')||raw.includes('画面中的参考产品，无法确认品牌型号时明确说明'))throw Error('这里需要粘贴模型回复，请勿粘贴任务或模板。');
 const analysis=extractAnalysisJson(raw);
 for(const ident of [analysis.videoId,analysis.video_id]){
  if(ident!=null&&ident!==item.videoId)throw Error('视频编号不匹配。请确认是 '+item.videoId+' 的回复，编号要保留为字符串。');
 }
 if([analysis.videoUrl,analysis.video_url].some(url=>url&&url!==item.url))throw Error('返回的原片链接与当前视频不一致。');
 const video={...item,analysis,raw};
 // Use the exact same conversion and validation that materializes the server project.
 importReverseBatch({product:payload.product,sources:[],recipes:[],library:[],analyses:{},analysisRecords:{}},{videos:[video]});
 return {product:payload.product,items:[video]};
}
