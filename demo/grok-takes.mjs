import {partitionSpeech} from './speech-timing.mjs';

// Match photos to final Imagine takes, after both 15s and 10s splits. Prefer
// distinct shots, but never leave the images bound to that shot or change a pin.
export function assignFirstFrames(slots){
 const used=new Map(),assigned=[],owner=new Map();
 const mark=id=>used.set(id,(used.get(id)||0)+1);
 slots.forEach(({options,pin},i)=>{
  if(!options.length)throw Error('第 '+(i+1)+' 段没有可用的商品图，请返回编排选择配图。');
  if(pin&&!options.includes(pin))throw Error('第 '+(i+1)+' 段的首帧已不在本镜配图中，请重新选择。');
  if(pin){assigned[i]=pin;mark(pin);}
 });
 function place(i,seen){
  const choices=slots[i].options.filter(k=>!used.has(k)&&!seen.has(k));
  for(const k of [...choices.filter(x=>!owner.has(x)),...choices.filter(x=>owner.has(x))]){
   if(seen.has(k))continue;
   seen.add(k);
   if(!owner.has(k)||place(owner.get(k),seen)){
    assigned[i]=k;owner.set(k,i);return true;
   }
  }
  return false;
 }
 slots.forEach((_,i)=>{if(!assigned[i])place(i,new Set());});
 for(const k of owner.keys())mark(k);
 slots.forEach(({options},i)=>{
  if(assigned[i])return;
  const sorted=[...options].sort((a,b)=>used.get(a)-used.get(b)||Number(a===assigned[i-1])-Number(b===assigned[i-1]));
  assigned[i]=sorted[0];mark(assigned[i]);
 });
 return assigned;
}

export function bindPhoto(text,first){
 return String(text||'').replace(/(?<![A-Za-z0-9])IMG\d{2,}(?![A-Za-z0-9])/gi,first);
}

// A take uses one product image. Narration can be recorded separately for a consistent voice.
export function imagineTakes(source,rows,limit=10,voice=false,pins={}){
 if(![6,10,15].includes(limit))throw Error('片段上限无效');
 const takes=[];
 const slots=rows.flatMap(r=>Array.from({length:Math.ceil(r.duration/limit)},(_,i)=>{
  const key=JSON.stringify([r.id,r.duration,limit,i]);
  const author=limit===10&&!voice&&r.grokPrompts?.length===Math.ceil(r.duration/limit)?r.grokPrompts[i]:'';
  const explicit=Array.from(new Set(author?.match(/IMG\d{2,}/g)||[]));
  const hint=explicit.length===1&&r.imageIds.includes(explicit[0])?explicit[0]:null;
  return {key,options:r.imageIds,pin:pins[key]||r.firstImages?.[i]||r.firstImage||hint};
 }));
 const frames=assignFirstFrames(slots);
 let timeline=0;
 for(const r of rows){
  const count=Math.ceil(r.duration/limit);
  const lines=partitionSpeech(r.text||'',count);
  const cut=i=>Math.round(i*r.duration/count*(Number.isInteger(r.duration)?1:1000))/(Number.isInteger(r.duration)?1:1000);
  const facts=source.facts.filter(f=>r.factIds.includes(f.id)&&f.verified!==false).map(f=>f.text);
  for(let i=0;i<count;i++){
   const duration=Number((cut(i+1)-cut(i)).toFixed(3));
   const text=lines[i]||'';
   const first=frames[takes.length],slot=slots[takes.length];
   const id='G'+String(takes.length+1).padStart(2,'0');
   const prompt=[
    `只生成一个 ${duration} 秒、9:16 的竖屏视频。上传的商品图是首帧依据，保留同款同色、左右布局和结构。`,
    '统一风格 '+(source.style||'自然生活纪实，柔和侧光，平稳运镜'),
    '画面 '+r.visual,
    count>1?`本段只执行上面动作的第 ${i+1}/${count} 部分（原镜头 ${cut(i)}–${cut(i+1)} 秒），勿重复其他部分。`:'',
    '情绪 '+(r.emotion||'自然'),
    facts.length?'只允许体现这些商品事实 '+facts.join('。'):'',
    voice&&text?`口播使用 ${source.language}，仅说原句「${text}」。避免背景音乐压住人声。`:'保留自然环境音和动作声，不生成旁白或音乐。口播后期统一配音。',
    '动作符合真实受力，镜头末尾稳定，方便接下一段。禁止改变产品、增加部件、画内文字、字幕或水印。'
   ].filter(Boolean).join('\n');
   const authored=limit===10&&!voice&&r.grokPrompts?.length===count&&r.grokPrompts[i]?.trim();
   const content=bindPhoto(authored?r.grokPrompts[i]:prompt,first);
   takes.push({id,first,duration,start:timeline,text,prompt:content,kind:r.kind,sourceId:r.id,key:slot.key,options:slot.options});
   timeline=Number((timeline+duration).toFixed(3));
  }
 }
 return takes;
}
