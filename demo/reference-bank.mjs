import {categoryOfAsset,categoryOfProduct} from './library-category.mjs?v=20261209-studio-1';
import {HISTORY_PROJECT_ID} from './reverse-history.mjs';
import {backendBase} from './backend-base.mjs';
import {conflictingScenes} from './reference-labels.mjs';

export const scopeNames={current:'当前选中的视频',product:'这款商品用过的视频',all:'素材库 · 同类商品',global:'素材库 · 全部视频'};
const clean=v=>String(v??'').trim();
const ownerOf=p=>({productAsin:p?.asin||p?.sku,productName:p?.name,market:p?.market});
const videoNumber=v=>clean(v).match(/(?:^|[^\d])(\d{15,24})(?!\d)/)?.[1];
export function videoKey(src={}){
 const url=clean(src.url);
 const id=src.videoId||videoNumber(url.split(/[?#]/)[0])||videoNumber(src.id);
 if(id)return String(id);
 if(url){
  try{
   const u=new URL(url,'http://localhost');
   for(const k of ['token','expires','signature','utm_source'])u.searchParams.delete(k);
   u.hash='';return u.href;
  }catch{return url;}
 }
 return src.fileKey||src.id||'';
}
const valid=a=>a&&!a.superseded&&!['own','demo'].includes(a.origin)&&['H','S','C'].includes(a.kind)&&
 clean(a.start)&&+a.start>=0&&+a.end>+a.start&&Number.isFinite(+a.end);
const sourceOf=(s,a)=>a.sourceSnapshot||[...s.sources||[],...s.referenceSources||[]].find(v=>v.id===a.sourceId)||{id:a.sourceId};
function fingerprint(value){
 let hash=2166136261;
 for(const c of value)hash=Math.imul(hash^c.charCodeAt(0),16777619);
 return (hash>>>0).toString(36);
}
export function buildBank(s,local,{assets=[],history=[],projects=[]}={}){
 const category=categoryOfProduct(s.product).id,product=ownerOf(s.product);
 const sources=s.sources||[],active=sources.find(x=>x.id===s.canvasCreation?.sourceId);
 const fallback=sources.find(x=>x.enabled!==false);
 const picks=s.candidatePicks?.length?s.candidatePicks:[active||fallback].filter(Boolean);
 const current=new Set(picks.map(videoKey).filter(Boolean));
 const rows=new Map(),trash=new Set(),used=new Set(local.map(a=>a.id));
 function add(a,src,owner,from,meta={}){
  if(!valid(a)||!src)return;
  if(/^https?:\/\/example\.com\/(qa|test)(?:[/?#]|$)/i.test(src.url)||/^QA fixture only/i.test(a.visual)||a.title==='镜头主题'&&a.visual==='实际画面与动作')return;
  const key=videoKey(src);
  if(!key||(!meta.local&&!src.url&&!src.fileKey&&!videoNumber(key)))return;
  const slot=JSON.stringify([key,a.kind,+a.start,+a.end]);
  if(meta.deleted){trash.add(slot);return;}
  if(trash.has(slot)&&!meta.local&&!meta.sharedAssetId)return;
  let type=categoryOfAsset({...a,sourceSnapshot:src});
  if(type.id==='unknown')type=categoryOfProduct({name:owner?.productName,category:meta.category});
  const own=!!product.productAsin&&owner?.productAsin===product.productAsin&&owner.market===product.market;
  let row=rows.get(slot);
  if(!row){
   let ref=a;
   if(!meta.local){
    const root='BANK-'+fingerprint(slot);
    let id=root,n=1;
    while(used.has(id))id=root+'-'+n++;
    used.add(id);
    const sourceId=videoNumber(key)?'REV-'+key:'BANK-SRC-'+fingerprint(key);
    ref={id,sourceId,sourceSnapshot:{...src,id:sourceId},origin:'reverse',kind:a.kind,start:+a.start,end:+a.end,
     categoryKey:type.id,title:a.title||'参考片段',confirmed:false,rev:1,adapted:false,
     originProject:owner?.projectId||from,sharedOwner:owner,sharedAssetId:meta.sharedAssetId,sharedRevision:meta.revision,
     originalReferenceId:a.id||a.key,sourceLabel:a.sourceLabel};
    for(const field of ['text','translation','visual','sellingPoint','evidence','method','reason','tag','displayType','buyingPoint'])
     if(typeof a[field]==='string')ref[field]=a[field];
   }
   row={ref,key,src,from,type,owners:new Set(),product:false,current:current.has(key)};
   rows.set(slot,row);
  }
  if(owner?.productAsin)row.owners.add(owner.productAsin);
  if(own)row.product=true;
  if(row.type.id==='unknown'&&type.id!=='unknown')row.type=type;
 }
 for(const a of local){
  const p=s.analysisRecords?.[a.analysisRef]?.ourProductSnapshot||a.createdForProduct||a.productSnapshot;
  add(a,sourceOf(s,a),a.sharedOwner||ownerOf(p),'本项目',{local:true});
 }
 for(const item of assets){
  if(item.type!=='reference')continue;
  const {asset:a,source}=item.payload||{};
  if(!a)continue;
  add({...a,title:item.title||a.title},source||a.sourceSnapshot,item.owner,'共享素材库',
   {sharedAssetId:item.id,revision:item.revision,deleted:item.deletedAt});
 }
 for(const r of history){
  if(!['reviewed','imported'].includes(r.status)||r.analysis?.origin==='demo')continue;
  const src={...r.sourceSnapshot,url:r.video?.url||r.sourceSnapshot?.url,videoId:r.video?.id||r.sourceSnapshot?.videoId};
  for(const a of r.analysis?.segments||[])add(a,src,{...ownerOf(r.ourProduct),projectId:HISTORY_PROJECT_ID},'反解历史',{category:r.category});
 }
 for(const {id,state} of projects){
  if(!state?.product)continue;
  for(const a of state.library||[]){
   if(a.originProject||a.sharedAssetId)continue;
   const p=state.analysisRecords?.[a.analysisRef]?.ourProductSnapshot||a.createdForProduct||a.productSnapshot||state.product;
   add(a,sourceOf(state,a),{...ownerOf(p),projectId:id},'已存项目');
  }
 }
 const global=[...rows.values()].sort((a,b)=>a.key.localeCompare(b.key)||a.ref.start-b.ref.start);
 // The first source can belong to the previous product after a switch.
 if(!active&&!s.candidatePicks?.length&&fallback&&category!=='unknown'){
  const found=global.find(r=>r.current&&r.type.id!=='unknown');
  const prior=found?.type.id||categoryOfProduct(fallback).id;
  if(prior!=='unknown'&&prior!==category)current.clear();
 }
 const groups=Map.groupBy(global,r=>r.key);
 for(const list of groups.values()){
  if(conflictingScenes(list[0].type,list))for(const r of list)r.needsReview=true;
  for(const r of list)r.current=current.has(r.key);
 }
 const scopes={current:global.filter(r=>r.current),product:global.filter(r=>r.product),
  all:global.filter(r=>category!=='unknown'&&r.type.id===category),global};
 const initial=['current','product','all'].find(k=>scopes[k].some(x=>x.ref.kind==='S'))||'current';
 return {scopes,initial,current,category};
}

async function read(path){
 const r=await fetch(backendBase()+path,{signal:AbortSignal.timeout(15000),cache:'no-store'});
 if(!r.ok)throw Error(String(r.status));
 return r.json();
}
export async function loadBank(){
 const missing=[];
 async function attempt(name,fn){
  try{return await fn();}catch(e){missing.push(name);return [];}
 }
 const [assets,history,projects]=await Promise.all([
  attempt('共享素材库',async()=> (await read('/api/library/assets?includeDeleted=1&view=references')).assets),
  attempt('反解历史',async()=>{
   try{return (await read('/api/projects/'+HISTORY_PROJECT_ID)).project?.state?.records||[];}
   catch(e){if(e.message==='404')return [];throw e;}
  }),
  attempt('已存项目',async()=>{
   const {records}=await read('/api/catalog-batch');
   const ids=[...new Set(records.map(r=>r.projectId).filter(Boolean))];
   const results=[];
   for(let i=0;i<ids.length;i+=4){
    const batch=await Promise.allSettled(ids.slice(i,i+4).map(async id=>(await read('/api/projects/'+encodeURIComponent(id))).project));
    for(const r of batch)if(r.status==='fulfilled'&&r.value)results.push(r.value);else if(!missing.includes('部分项目'))missing.push('部分项目');
   }
   return results;
  })
 ]);
 return {assets,history,projects,missing};
}
