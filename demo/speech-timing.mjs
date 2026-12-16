// Word counts estimate reading time only. Audio-aligned cues can replace them later.
const precision=value=>Math.round(value*1000)/1000;
export function speechUnits(text){
 const s=String(text||'');
 return (s.match(/[\u3400-\u9fff]|[\p{L}\p{N}]+(?:[’'.,-][\p{L}\p{N}]+)*/gu)||[]).length;
}
export function speechEstimate(text,language){
 const speed=language?.startsWith('zh')?4:2.55;
 return Math.ceil(speechUnits(text)/speed);
}
export function readingWarnings(shots,language){
 return shots.flatMap((r,i)=>{
  const needed=speechEstimate(r.text,language);
  return needed>r.duration+1?[{index:i,message:'镜头 '+(i+1)+' 口播偏快，建议约 '+needed+' 秒'}]:[];
 });
}
export function distributeSpeech(shots,total,language){
 if(!shots.length||!Number.isInteger(total)||total<15||total>60)throw Error('配时需要 15–60 秒的整数总时长');
 if(total<shots.length)throw Error('镜头过多，请先调整成片时长');
 const floor=Math.min(4,Math.floor(total/shots.length));
 const durations=shots.map(()=>floor);
 const weights=shots.map(r=>Math.max(1,speechEstimate(r.text,language)));
 for(let i=total-floor*shots.length;i>0;i--){
  const priority=weights.map((w,j)=>w/(durations[j]+.5));
  durations[priority.indexOf(Math.max(...priority))]++;
 }
 return durations;
}
// Keep punctuation with its phrase, including CJK without spaces. Preserve original whitespace.
export function partitionSpeech(text,parts){
 if(parts===1)return [text];
 const tokens=text.match(/[一-鿿][，。！？、：；]?\s*|[^一-鿿\s]+\s*|\s+/gu)||[];
 let offset=0;
 const result=[];
 for(let i=0;i<parts-1;i++){
  const aim=offset+(tokens.length-offset)/(parts-i);
  let cut=Math.ceil(aim),cost=Infinity;
  const min=Math.min(offset+1,tokens.length);
  const max=Math.max(min,tokens.length-(parts-i-1));
  for(let j=min;j<=max;j++){
   const punctuation=/[.?!。？！]["”'’]?\s*$/u.test(tokens[j-1])?2:/[,;:—，；：]\s*$/u.test(tokens[j-1])?1:0;
   const value=Math.abs(j-aim)-punctuation*Math.min(1.8,(aim-offset)*.18);
   if(value<cost){cost=value;cut=j;}
  }
  result.push(tokens.slice(offset,cut).join(''));offset=cut;
 }
 result.push(tokens.slice(offset).join(''));
 return result;
}
export function speechStats(shots,language='en-GB'){
 const cjk=language?.startsWith('zh'),de=language?.startsWith('de');
 const count=shots.reduce((n,s)=>n+speechUnits(s.text),0);
 const total=shots.reduce((n,s)=>n+Number(s.duration||0),0);
 const seconds=Math.round(count/(cjk?3.9:de?2.05:2.2));
 const target=Math.max(30,Math.min(50,seconds||40));
 const low=Math.round(total*(cjk?3.5:de?1.9:2.1)),high=Math.round(total*(cjk?4.3:de?2.3:2.5));
 const unit=cjk?'字':'词';
 const hint=(count<low?'留白偏多，可缩短时长或补充卖点演示。':count>high?'口播偏密，可精简文案或延长时间。':'语速适中。')+'按 '+total+' 秒建议 '+low+'–'+high+' '+unit+'。';
 return {count,unit,seconds,target,hint};
}
export function captionCues(rows){
 const cues=[];
 for(const r of rows){
  const text=r.text.trim();
  if(!text)continue;
  const tokens=text.match(/[\u3400-\u9fff][，。！？、：；]?\s*|[^\u3400-\u9fff\s]+\s*|\s+/gu)||[];
  const limit=/[\u3400-\u9fff]/u.test(text)?16:43;
  const phrases=[];
  let current='';
  for(const token of tokens){
   if(current&&(current+token).trim().length>limit){phrases.push(current.trim());current='';}
   current+=token;
   if(current.trim().length>=limit*.38&&/[.!?。！？;；]["”’]?\s*$/u.test(current)){phrases.push(current.trim());current='';}
  }
  if(current.trim())phrases.push(current.trim());
  const weights=phrases.map(x=>Math.max(1,(x.match(/[\u3400-\u9fff]|[^\s\u3400-\u9fff]+/gu)||[]).length));
  const total=weights.reduce((a,b)=>a+b,0);
  let pos=0,from=r.start;
  phrases.forEach((phrase,i)=>{
   pos+=weights[i];
   const end=i===phrases.length-1?r.end:precision(r.start+r.duration*(.7*pos/total+.3*(i+1)/phrases.length));
   cues.push({start:from,end,text:phrase});from=end;
  });
 }
 return cues;
}
