export function sampleToAssets(sample,ids){
 const source={id:`REF-${sample.source.video_id}`,rev:1,title:sample.product_reported||'用户反解参考视频',url:sample.source.url,duration:sample.source.reported_metadata.duration_seconds,sourceKind:'user_analysis',metadataVerified:false};
 const assets=sample.assets.filter(a=>ids.includes(a.id)).map(a=>({...structuredClone(a),rev:1,sourceId:source.id,sourceRev:1,start:a.ranges[0].start,end:a.ranges[0].end,sourceSnapshot:structuredClone(source),origin:'user_provided_jimeng_analysis',confirmed:false,adapted:false,factId:'',text:a.title,visual:a.evidence,adaptedText:'',adaptedVisual:'',tag:a.classification,level:'未分级',analysisRef:`sample:${sample.source.video_id}:v1`}));
 return {source,assets};
}
export function sharedShotWarnings(recipe){const shots=new Map();for(const {asset:a} of recipe?.parts||[])for(const id of a.source_shots||[]){const key=`${a.sourceId}:${id}`;if(!shots.has(key))shots.set(key,[]);shots.get(key).push(a.id);}return [...shots].filter(([,ids])=>ids.length>1).map(([key,ids])=>`${key.split(':').at(-1)} 被 ${ids.join('、')} 共用：原片时间不可重复累计；请重排、合并或重新设计镜头。`);}
