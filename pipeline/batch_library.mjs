// Import by the same rules as the browser. The job owns its snapshot; no active-tab state.
import {readFileSync} from 'node:fs';
import {importReverseBatch} from '../demo/reverse-import.mjs';
const {product,items,runId}=JSON.parse(readFileSync(0,'utf8'));
const snapshot={schema:2,product,batch:'自动反解 · '+product.market+' '+product.asin+' · '+product.name,
 libraryProjectId:'auto-'+runId,referenceSources:[],sources:[],analyses:{},analysisRecords:{},library:[],recipes:[],
 reverseReviewPolicy:1,workspaceStep:2,workspaceCanvasMode:true,selection:{hook:'',selling:[],cta:''},candidatePicks:[]};
let state=snapshot;
const errors=[];
for(const item of items){
 try{
  const video={title:item.title,url:item.url,videoId:item.videoId,raw:item.raw||'',analysis:item.analysis};
  const result=importReverseBatch(state,{videos:[video]});
  state=result.state;
  state.candidatePicks.push({id:item.videoId,url:item.url,title:item.title});
 }catch(err){errors.push({videoId:item.videoId,error:err.message});}
}
state.sources.forEach((s,i)=>{s.slot=i+1;});
state.batchProducts=state.sources.map(s=>({key:s.id}));
state.workspaceVideo=state.sources[0]?.id;
process.stdout.write(JSON.stringify({state,errors}));
