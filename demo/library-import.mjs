const supported={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4'};
export async function importLibraryFiles(files,options,h){
 const result={saved:[],failed:[]};
 for(const [index,file] of Array.from(files).entries()){
  try{
   if(h.isCurrent&&!h.isCurrent())throw Error('当前项目已切换，请在原项目继续导入');
   const ext=file.name.split('.').at(-1).toLowerCase(),text=['txt','md'].includes(ext),mime=file.type||supported[ext]||'';
   if(!text&&!/^(image|video|audio)\//.test(mime))throw Error('不支持此格式，请选择图片、视频、音频、TXT或Markdown');
   if(!file.size||file.size>(text?2:200)*1024*1024)throw Error(text?'文字文件须在2MB以内':'媒体文件须在200MB以内且非空');
   if(options.type==='reference'&&!mime.startsWith('video/'))throw Error('爆款原视频请导入视频文件；拆解文本请使用反解回填入口');
   const item={id:'ASSET-'+crypto.randomUUID(),type:options.type,subtype:options.type==='reference'?'video':'',title:files.length===1&&options.title?.trim()?options.title.trim():file.name.replace(/\.[^.]+$/,''),description:options.description?.trim()||'',owner:structuredClone(options.owner),general:!!options.general,reviewed:false,originalFilename:file.name};
   if(text)item.description=[item.description,await file.text()].filter(Boolean).join('\n\n');
   else{const uploadFile=file.type?file:new File([file],file.name,{type:mime});item.mediaId=await h.upload(uploadFile);item.url=h.mediaUrl(item.mediaId);item.mediaType=mime;}
   if(h.isCurrent&&!h.isCurrent())throw Error('上传期间项目已切换；文件已保留，尚未写入新项目');
   await h.save(item);result.saved.push(item);
  }catch(error){result.failed.push({name:file.name,error:error.message});}
  h.progress?.({completed:index+1,total:files.length,saved:result.saved.length,failed:result.failed.length});
 }
 return result;
}
