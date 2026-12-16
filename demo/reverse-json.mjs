import {escapeLineValueQuotes} from './quote-compat.mjs';
// Format-only compatibility. Never infer observations, labels or timestamps.
function compatibleJson(raw){
 let output='',quoted=false,escaped=false;const fixes=new Set();
 for(let i=0;i<raw.length;i++){
  const ch=raw[i];
  if(quoted){
   if(escaped){output+=ch;escaped=false;continue;}
   if(ch==='\\'){output+=ch;escaped=true;continue;}
   if(ch==='"'){quoted=false;output+=ch;continue;}
   if(ch.charCodeAt(0)<32){output+=JSON.stringify(ch).slice(1,-1);fixes.add('已兼容文字字段中的换行或控制字符');continue;}
  }else{
   if(ch==='"')quoted=true;
   if(ch===','&&/^[\s]*[}\]]/.test(raw.slice(i+1))){fixes.add('已兼容末尾多余逗号');continue;}
  }
  output+=ch;
 }
 return {text:output,warnings:[...fixes]};
}
function syntaxMessage(error,text){
 const position=Number(String(error.message).match(/position\s+(\d+)/)?.[1]);
 const location=String(error.message).match(/line\s+(\d+)\s+column\s+(\d+)/);
 const before=Number.isFinite(position)?text.slice(0,position):'';
 const line=location?.[1]||before.split('\n').length,column=location?.[2]||(before.length-before.lastIndexOf('\n'));
 const offset=Number.isFinite(position)?position:text.split('\n').slice(0,Number(line)-1).reduce((n,x)=>n+x.length+1,0)+Number(column)-1;
 const nearby=text.slice(Math.max(0,offset-40),Math.min(text.length,offset+65)).replace(/[\r\n]+/g,' ');
 return `JSON格式错误：第${line}行、第${column}列附近。出错位置附近：${nearby}。常见原因是文字中含未转义的英文双引号，例如印有 \"标签\" 应在JSON中写为 \\"标签\\"。请使用“复制格式修复任务”仅修复格式；原文保留，不猜测或补写镜头。`;
}
function extractStructuredResultStrict(input,field='segments'){
 const label=field==='rows'?'镜头评估':'镜头';
 let raw=String(input||'').trim();let unwrapped=false;if(raw.startsWith('\"')){try{const decoded=JSON.parse(raw);if(typeof decoded==='string'&&decoded.trim().startsWith('{')){raw=decoded.trim();unwrapped=true;}}catch{}}if(!raw)throw Error('还没有粘贴内容');
 const candidates=[],failures=[];let truncated=false;
 for(let i=0;i<raw.length;i++){
  if(raw[i]!=='{')continue;
  const start=i;let depth=0,quoted=false,escaped=false,closed=false;
  for(;i<raw.length;i++){
   const ch=raw[i];
   if(quoted){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')quoted=false;continue;}
   if(ch==='"'){quoted=true;continue;}
   if(ch==='{')depth++;
   else if(ch==='}'&&--depth===0){
    closed=true;const block=raw.slice(start,i+1);let value,warnings=[];
    try{value=JSON.parse(block);}catch(original){
     const compatible=compatibleJson(block);
     try{value=JSON.parse(compatible.text);warnings=compatible.warnings;}
     catch{failures.push(syntaxMessage(original,block));break;}
    }
    const analysis=value?.analysis&&typeof value.analysis==='object'?value.analysis:value;
    candidates.push({analysis,warnings});break;
   }
  }
  if(!closed)truncated=true;
 }
 const analyses=candidates.filter(x=>Object.hasOwn(x.analysis,field));
 if(analyses.length>1)throw Error('检测到多个视频分析JSON，请只粘贴当前这一条视频的完整返回，避免混入其他视频。');
 // A broken neighbouring object could be another incomplete analysis: do not silently skip it.
 if(truncated)throw Error('返回内容不完整，JSON可能被截断或引号未闭合。请等待即梦输出结束，并复制从开头 { 到最后 } 的完整返回。');
 if(failures.length)throw Error(failures[0]);
 const result=analyses[0];
 if(!result){
  if(candidates.length)throw Error(`返回JSON缺少 ${field} ${label}列表。请按当前任务结构返回完整内容，不要只复制基础信息或卖点汇总。`);
  throw Error('未找到JSON，请粘贴即梦的完整分析返回，不是任务提示词或视频链接。');
 }
 if(!Array.isArray(result.analysis[field]))throw Error(`${field} 必须是${label}数组，请整理结构，不补写观察。`);
 if(field!=='matches'&&!result.analysis[field].length)throw Error(`${label}列表为空（${field}: []），没有可回填的镜头；请重新获取完整结果，不要补造镜头。`);
 if(unwrapped)result.warnings.push('已解开外层JSON字符串包装，未修改字段内容');return result;
}
export function extractStructuredResult(input,field='segments'){
 try{return extractStructuredResultStrict(input,field);}catch(original){
  const repaired=escapeLineValueQuotes(String(input||''));
  if(!repaired.count)throw original;
  let result;try{result=extractStructuredResultStrict(repaired.text,field);}catch{throw original;}
  result.warnings.push(`已在本地兼容文字字段内未转义的英文双引号（${repaired.count}处）；原文保留，未补写镜头或时间`);
  result.formatRepairs={kind:'line-value-quote-escaping',insertedEscapes:repaired.count};
  return result;
 }
}
export const extractAnalysisResult=input=>extractStructuredResult(input,'segments');
export const extractAnalysisJson=input=>extractAnalysisResult(input).analysis;
