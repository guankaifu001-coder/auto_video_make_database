export function productFromVersion({spu,version,category},previous={}){
 const specs=version.specs||{};
 const spec=(...keys)=>{for(const key of keys){const match=Object.keys(specs).find(k=>k.includes(key)&&specs[k]);if(match)return String(specs[match]);}return '';};
 return {rev:(previous.rev||0)+1,name:version.title||spu.title||'',category,asin:version.asin,market:version.site,sku:version.skus?.[0]||'',
  size:spec('尺寸','长宽高','规格'),material:spec('材质','面料'),storage:spec('储物'),bed:spec('成床','展开方式','变形方式'),
  facts:[...(version.bullets||[]).map((b,i)=>({id:`P0${i+1}`,text:b.text||b.original||'',verified:false,source:`ASIN ${version.asin} 五点${b.index||i+1}`})),...Object.entries(specs).filter(([,v])=>v!=null&&String(v).trim()).map(([k,v],i)=>({id:'SPEC'+(i+1),text:k+'：'+v,verified:false,source:`ASIN ${version.asin} 规格表`}))],
  specs:structuredClone(specs),titleOriginal:version.titleOriginal||'',claims:(version.bullets||[]).map(b=>({text:b.text,original:b.original})),images:[...(version.images||[])],price:version.price,
  contextIsolationVersion:1,ourPick:{spu:spu.spu,spuTitle:spu.title,category,asin:version.asin,site:version.site,titleOriginal:version.titleOriginal}};
}
