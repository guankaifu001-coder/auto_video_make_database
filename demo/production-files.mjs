import {backendBase} from './backend-base.mjs';
import {clipRows,seconds,roles,speech,srt,roundTime} from './storyboard.mjs';
import {scriptDocument} from './auto-reference-flow.mjs';
import {modelPrompt} from './generation-package.mjs?v=20261211-segment-script-1';

export function scriptText(s,shots){
 const c=s.canvasCreation;
 return [(c.displayName||s.product.name)+' · '+s.product.asin, shots.length+' 个镜头 · '+seconds(shots)+' 秒 · '+c.language, '全片风格',c.styleBrief||'以商品图为准',
 '连续口播',speech(shots),'逐镜制作指令',...clipRows(shots).map(r=>`${r.start}–${r.end} 秒 · ${roles[r.kind]} · ${r.title}
口播及字幕　${r.text||'无'}
情绪　${r.emotion||'未标注'}
依据　${r.factIds.join('、')||'不添加商品主张'}
视频提示词　${c.displayName||s.product.name}，${r.duration} 秒，9:16，使用我方 ${r.imageIds.join('、')}，${(c.styleBrief||'保留产品原貌').replace(/[。]+$/,'')}。${r.visual.replace(/[。]+$/,'')}。保持商品原貌，不生成字幕或水印。`)].join('\n\n');
}

export function shotLinks(s){
 const c=s.canvasCreation,all=[...s.sources||[],...s.referenceSources||[]];
 let t=0;
 return c.shots.map((row,i)=>{
  const start=t;t=roundTime(start+Number(row.duration));
  const ids=row.referenceIds||[c.segmentMatches?.[i]?.referenceId].filter(Boolean);
  const refs=ids.map(id=>{
   const a=s.library.find(x=>x.id===id)||{};
   const source=a.sourceSnapshot||all.find(x=>x.id===a.sourceId&&(!a.sourceRev||x.rev===a.sourceRev));
   const url=/^https?:\/\//i.test(source?.url)?source.url.split('#')[0]:'';
   return {id,title:a.title||source?.title||id,url,start:Number(a.start)||0,end:Number(a.end)||0};
  });
  return {shotId:row.id,start,end:t,refs,imageIds:row.imageIds,factIds:row.factIds};
 });
}

const MB=1024*1024;
async function getVideo(url,limit){
 if(limit<=0)throw Error('参考文件合计超过 200 MB');
 const videoId=url.split('/').at(-1).slice(0,-4);
 const resp=await fetch(backendBase()+'/api/catalog-batch/reference/'+videoId,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(38000),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
 if(!resp.ok||!resp.body)throw Error('原片下载失败');
 const size=Number(resp.headers.get('Content-Length'));
 if(size>limit){await resp.body.cancel();throw Error('原片超过打包上限');}
 const reader=resp.body.getReader(),parts=[];
 let total=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  total+=value.byteLength;
  if(total>limit){await reader.cancel();throw Error('原片超过打包上限');}
  parts.push(value);
 }
 const blob=new Blob(parts,{type:'video/mp4'});
 if(await blob.slice(4,8).text()!=='ftyp')throw Error('原片格式无效');
 return blob;
}

export async function productionFiles(s,pack,add,withVideo,progress=()=>{}){
 const timeline=shotLinks(s),urls=[...new Set(timeline.flatMap(x=>x.refs.map(r=>r.url)).filter(Boolean))],videos=[];
 let budget=200*MB;
 for(const [i,url] of urls.entries()){
  const record={url,filename:null};
  videos.push(record);
  if(!withVideo){record.reason='已选择仅附链接';continue;}
  if(!/^https:\/\/live\.kalowave\.cn\/video\/\d+\.mp4$/.test(url)){record.reason='其他来源请通过原片链接查看';continue;}
  progress('正在打包参考视频 '+(i+1)+' / '+urls.length);
  try{
   const blob=await getVideo(url,Math.min(100*MB,budget));
   budget-=blob.size;
   record.filename='references/video-'+String(i+1).padStart(2,'0')+'.mp4';
   add(record.filename,blob);
  }catch(err){record.reason='无法读取原片，请通过链接查看。'+err.message;}
 }
 pack.timeline=timeline;pack.referenceVideos=videos;
 const review=pack.status==='reviewed_handoff'?'已审阅':'草稿待核对';
 add('script.md',scriptDocument(s));
 add('script.txt',review+'\n'+scriptText(s,pack.shots));
 add('subtitles.srt',srt(pack.shots));
 add('references/index.json',JSON.stringify({videos,timeline},null,2));
 add('references/来源与时间点.txt',timeline.map(r=>r.shotId+'  成片 '+r.start+'–'+r.end+' 秒\n'+r.refs.map(a=>
  a.id+'  '+a.title+'  原片 '+a.start+'–'+a.end+' 秒\n'+(videos.find(v=>v.url===a.url)?.filename||'链接参考')+'  '+a.url).join('\n')).join('\n\n'));
 const clips=clipRows(pack.shots);
 pack.clips=clips.map(r=>({id:r.id,start:r.start,end:r.end,sourceShotId:pack.shots[r.sourceIndex].id}));
 for(const [i,r] of clips.entries())add('clips/'+String(i+1).padStart(2,'0')+'.txt',modelPrompt(pack,'generic',r));
 return '参考视频 '+videos.filter(x=>x.filename).length+'/'+videos.length+' 个已打包，原片链接与时间点见 references。';
}
