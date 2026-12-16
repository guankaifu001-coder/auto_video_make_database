import {resolveLibraryOwner} from './library-ownership.mjs';
import {newCreation} from './generation-package.mjs?v=20261211-segment-script-1';
const clone=x=>structuredClone(x);
export const LIBRARY_TYPES={character:'角色',scene:'场景',product:'产品',style:'风格',reference:'爆款参考'};
const hash=x=>{let a=2166136261,b=5381;for(const c of JSON.stringify(x)){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b,33)^c.charCodeAt(0);}return (a>>>0).toString(16)+(b>>>0).toString(16);};
export const libraryOwner=resolveLibraryOwner;
export function collectSharedAssets(s){const owner=libraryOwner(s),assets=[];const add=(type,subtype,title,payload,status='pending',originKey='',itemOwner=owner)=>{const a={type,subtype,title,owner:clone(itemOwner),payload:clone(payload),status,originKey};a.id='LIB-'+hash(a);assets.push(a);};
 for(const a of s.library||[]){if(a.sharedAssetId||a.superseded||a.origin==='demo')continue;const record=s.analysisRecords?.[a.analysisRef],originalProduct=record?.ourProductSnapshot||a.createdForProduct||a.productSnapshot;const originalProject=record?.projectSnapshot||a.projectSnapshot||owner;const itemOwner=originalProduct?{...originalProject,productAsin:originalProduct.asin||'',productName:originalProduct.name||'',market:originalProduct.market||''}:{...originalProject,productAsin:'',productName:'历史商品归属待核对',market:'',ownershipNeedsReview:true};if(a.origin==='own'){add('style','own-script',a.title||a.id,{description:[a.text,a.visual].filter(Boolean).join('\n'),originalShot:a.canvasShot||null},a.confirmed?'reviewed':'pending',a.id+':'+a.rev,itemOwner);continue;}const source=a.sourceSnapshot||[...s.sources||[],...s.referenceSources||[]].find(x=>x.id===a.sourceId)||null;add('reference',a.kind,a.title||a.id,{asset:a,source,record:s.analysisRecords?.[a.analysisRef]||null},a.confirmed?'reviewed':'pending',a.id+':'+a.rev,itemOwner);}
 if(s.product?.asin&&(s.product.images?.length||s.product.facts?.length))add('product','product',s.product.name||s.product.asin,{images:s.product.images||[],facts:s.product.facts||[],asin:s.product.asin,market:s.product.market||''},'pending','product:'+s.product.rev);
 for(const a of s.libraryAssets||[]){if(!LIBRARY_TYPES[a.type]||a.sharedAssetId)continue;const before=assets.length;add(a.type,a.subtype||'',a.title,{description:a.description||'',url:a.url||'',mediaId:a.mediaId||'',mediaType:a.mediaType||'',...(a.originalFilename?{originalFilename:a.originalFilename}:{}),...(a.source?{source:clone(a.source)}:{}),...(a.rights?{rights:clone(a.rights)}:{}),derivedFrom:a.derivedFrom||null},a.reviewed?'reviewed':'pending',a.id,a.owner||owner);if(a.general){assets[before].owner={...assets[before].owner,general:true};assets[before].id='LIB-'+hash({...assets[before],id:undefined});}}
 return assets;
}
export function adoptSharedAsset(s,asset){const fresh=newCreation(s.product);if(s.canvasCreation?.productKey&&s.canvasCreation.productKey!==fresh.productKey)s.canvasCreation=fresh;s.canvasCreation={...fresh,...s.canvasCreation,productKey:fresh.productKey};const c=s.canvasCreation;c.libraryReferences||=[];const existing=c.libraryReferences.find(x=>x.id===asset.id);if(existing&&(existing.revision||1)===(asset.revision||1))return;
 const reference={id:asset.id,revision:asset.revision||1,type:asset.type,title:asset.title,owner:clone(asset.owner),payload:clone(asset.payload),status:asset.status};
 if(asset.type==='reference'&&!asset.payload.asset){
  if(!asset.payload.mediaType?.startsWith('video/')||!asset.payload.url)throw Error('该参考素材没有可用原视频');
  s.sources||=[];const id='SHARED-VIDEO-'+asset.id;
  if(!s.sources.some(v=>v.id===id))s.sources.push({id,rev:1,url:asset.payload.url,title:asset.title,enabled:true,duration:null,slot:s.sources.length+1,sharedAssetId:asset.id,sharedOwner:clone(asset.owner),sourceKind:'uploaded'});
  c.sourceId=id;
 }else if(asset.type==='reference'){
  const original=asset.payload.asset;if(!original||!['H','S','C'].includes(original.kind))throw Error('该参考片段类型无效');
  const source=asset.payload.source,sourceId=source?'SHARED-SRC-'+hash([asset.id,source.url]):null;
  s.sources||=[];s.referenceSources||=[];s.library||=[];
  if(source&&!s.sources.some(x=>x.id===sourceId)&&!s.referenceSources.some(x=>x.id===sourceId))s.sources.push({...clone(source),id:sourceId});
  const id='SHARED-'+asset.id,analysisRef=id+':analysis';s.analysisRecords||={};if(asset.payload.record)s.analysisRecords[analysisRef]=clone(asset.payload.record);
  const prior=s.library.findIndex(a=>a.id===id),updated={...clone(original),id,sourceId,analysisRef,sourceSnapshot:source?{...clone(source),id:sourceId}:null,sharedAssetId:asset.id,sharedOwner:clone(asset.owner),confirmed:asset.status==='reviewed'&&!!original.confirmed};if(prior<0)s.library.push(updated);else s.library[prior]=updated;
  c.referenceIds||=[];if(asset.status==='reviewed'&&!c.referenceIds.includes(id))c.referenceIds.push(id);
 }
 // Product files from another ASIN remain reference materials, never own evidence.
 if(existing)c.libraryReferences[c.libraryReferences.indexOf(existing)]=reference;else c.libraryReferences.push(reference);c.approvedHash=null;
}
