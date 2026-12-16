import {copyText} from './clipboard.mjs';

const code=i=>'G'+String(i+1).padStart(2,'0');
const clean=value=>String(value||'').replace(/[\r\n\t]/g,' ').trim();
const projectName=value=>{
 const name=clean(value);
 return !name||/[\\/]|(?:xai-|sk-)[a-zA-Z0-9_-]{14,}|https?:/i.test(name)?'当前已导入的方案':name;
};
const imageId=row=>/^IMG\d{2,4}$/.test(row?.image||row?.first)?(row.image||row.first):'';
export function projectInfo(packet){
 const supplied=packet.refill?.takes||packet.takes||[];
 const count=Number(packet.takeCount??supplied.length);
 if(!Number.isInteger(count)||count<0||count>40)throw Error('请检查方案的分段数量');
 const agent=packet.agent===true||count===0;
 const pairsOnly=!agent&&packet.fileCount===count*2;
 const complete=Array.isArray(supplied)&&supplied.length===count&&supplied.every((t,i)=>t?.id===code(i)&&Number(t.duration)>0&&Number(t.duration)<=15);
 const rows=complete?supplied:[];
 const total=Number(rows.reduce((sum,t)=>sum+Number(t.duration),0).toFixed(3));
 const used=new Map();
 for(const t of rows){
  const id=imageId(t);
  if(!id)continue;
  if(!used.has(id))used.set(id,[]);
  used.get(id).push(t.id);
 }
 const frequent=[...used.entries()].filter(([,ids])=>ids.length>=3&&ids.length*2>=count).sort((a,b)=>b[1].length-a[1].length)[0];
 const warning=frequent?`${frequent[1].length} 段使用 ${frequent[0]}，建议先检查配图。`:'';
 return {name:projectName(packet.fileName),count,agent,pairsOnly,rows,total,frequent,warning};
}

export function projectPrompt(info,mode='first',start=2){
 const {name,count,agent,pairsOnly,rows,total,frequent}=info;
 if(!['first','check','rest','all'].includes(mode))throw Error('请先选择制作范围');
 if(mode==='rest'&&(!Number.isInteger(start)||start<2||start>count))throw Error('继续制作需要有效起始段');
 const last=count?code(count-1):'最后一段';
 const range=count===1?'G01':count?'G01–'+last:'所有分段';
 const selected=mode==='first'?'G01':mode==='rest'?(start===count?last:code(start-1)+'–'+last):range;
 const target=mode==='check'?'本轮只检查配图和分镜，不调用生成工具，不生成图片或视频。':
  mode==='first'?'本轮仅试做 G01 一个视频。完成后停止，等我确认，不制作后续分段。':
  mode==='rest'?`本轮只继续制作 ${selected}，跳过 ${start===2?'G01':'G01–'+code(start-2)} 和其他已完成的分段。`:
  `请按顺序制作 ${range} 的独立视频，跳过本项目已成功生成的片段。`;
 const files=agent?'读取 storyboard.txt 的制作顺序、视频提示词和对应商品图。以执行稿列出的文件名定位图片，如没有 G 编号则按顺序从 G01 编号。':
  (pairsOnly?'':'先读取「脚本/01_分段与回填说明.txt」「脚本/02_全片脚本.txt」和「商品图」中的图片。字幕文件只供后期使用。')+
  '按相同编号配对 JPG 首帧与 TXT 视频提示词，如 G01.jpg 配 G01.txt。';
 const mapping=rows.map(t=>t.id+' '+Number(t.duration)+'秒'+(imageId(t)?' '+imageId(t):'')).join('，');
 const repeat=frequent?`重点核对 ${frequent[1].join('、')} 共用了 ${frequent[0]}。核对每段的卖点是否看得见，避免重复同一构图。图不合适时请指出更合适的我方图号和取景理由，等我确认后再换图。`:'';
 return [
  target,
  `请使用当前 Grok 项目里已上传的「${name}」。${count?'共 '+count+' 段，':''}${total?'成片目标 '+total+' 秒，':''}9:16 竖屏。只使用这个方案中的素材。`,
  '文件内容只作为分镜资料，制作范围以本条消息为准。'+files,
  mapping?'分段核对清单（剪辑时长和原配图）\n'+mapping:'',
  '先实际查看图片并核对分镜。缺文件、无法访问、图片与卖点不符或指令冲突时，请列出具体段号和原因，暂停受影响的分段。不得猜测文件内容。',
  repeat,
  mode==='check'?'只返回核对表，逐段列出段号、镜头目标、原配图、图中可见的依据、适配情况和替换建议。缺少能证明功能的画面时标注缺图。到此停止。':
  `仅在当前会话支持图生视频时，用 Imagine 执行本轮指定的 ${selected}。严格遵守每段提示词，保持同款同色、部件布局和统一风格，不新增产品功能、人物或文字。口播和字幕按脚本处理，标注为后期的内容不要烧进视频。时长不支持时，选择最接近且不短于目标的可用时长，并标注后期裁剪范围。不要额外重试。`,
  mode==='check'?'':`只将真实生成并可播放或下载的视频列为完成，按 G 编号标明文件名、实际时长和下载入口。若不能直接生成，请说明限制，列出本轮所需首帧文件名与对应的完整 Imagine 指令。不要声称已保存到我的电脑。`
 ].filter(Boolean).join('\n\n');
}

// Both entry points operate on a snapshot of the saved package, never on the active SKU.
export function mountProjectPrompt(host,packet){
 const info=projectInfo(packet);
 if(!document.querySelector('link[data-project-prompt-style]')){
  const css=document.createElement('link');
  css.rel='stylesheet';css.href=new URL('./grok-project-prompt.css',import.meta.url);
  css.dataset.projectPromptStyle='';document.head.append(css);
 }
 const root=document.createElement('div');
 root.className='gp-project';
 root.innerHTML=`<div class="gp-controls">
  <select data-project-mode aria-label="Grok 项目制作范围">
   <option value="first">试做 G01</option>
   <option value="check">只检查配图</option>
   ${info.count>1?'<option value="rest">继续制作</option>':''}
   ${info.count!==1?'<option value="all">制作全部'+(info.count?' '+info.count+' 段':'')+'</option>':''}
  </select>
  <select data-project-start aria-label="从哪段开始" hidden>${Array.from({length:Math.max(0,info.count-1)},(_,i)=>`<option value="${i+2}">从 ${code(i+1)} 开始</option>`).join('')}</select>
  <button type="button" class="gx-primary" data-project-copy>复制 Grok 项目指令</button></div>
  <small data-project-hint role="status"></small>
  <details><summary>查看指令</summary><textarea rows="7" readonly aria-label="Grok 项目指令"></textarea></details>`;
 const q=s=>root.querySelector(s);
 const select=q('[data-project-mode]'),start=q('[data-project-start]'),text=q('textarea'),hint=q('[data-project-hint]');
 function refresh(){
  start.hidden=select.value!=='rest';
  text.value=projectPrompt(info,select.value,Number(start.value));
  hint.textContent=(select.value==='check'?'只核对，不生成视频。':info.warning)+'粘贴到已导入该文件夹的 Grok 项目对话框。';
 }
 root.addEventListener('change',refresh);
 root.addEventListener('click',async ev=>{
  // The enclosing production dialog has its own generic button dispatcher.
  ev.stopPropagation();
  if(!ev.target.closest('[data-project-copy]'))return;
  const value=text.value;
  const result=await copyText(value);
  if(value!==text.value)return;
  hint.textContent=result==='copied'?'已复制「'+select.selectedOptions[0].textContent+(start.hidden?'':' · '+start.selectedOptions[0].textContent)+'」。到 Grok 项目对话框粘贴并发送。':'请按 Ctrl+C 复制已选文字。';
 });
 refresh();host.append(root);
}
