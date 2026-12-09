export async function pollReverseJob({jobId,base,timeoutMs=20*60*1000,now=Date.now,delay=ms=>new Promise(r=>setTimeout(r,ms)),fetcher=fetch,onProgress=()=>{}}){
 const deadline=now()+timeoutMs;
 while(now()<deadline){
  await delay(3000);if(now()>=deadline)break;
  try{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(15000,deadline-now())));
   let data;try{const response=await fetcher(`${base}/api/job/${jobId}`,{signal:controller.signal,cache:'no-store'});if(response.ok===false)throw Error(`HTTP ${response.status}`);data=await response.json();}finally{clearTimeout(timer);}
   onProgress(data);if(data.status==='done')return data;
  }catch(e){onProgress({connectionError:true,error:e.message});}
 }
 throw Error('拆解等待超时；服务端任务可能仍在运行，请检查任务记录后重试。');
}
