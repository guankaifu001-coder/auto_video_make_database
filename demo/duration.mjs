export const roundSeconds=value=>Math.round(Number(value)*1000)/1000;
export const totalDuration=parts=>roundSeconds((parts||[]).reduce((n,p)=>n+Number(p.duration),0));
export function assetDuration(asset){
 const explicit=Number(asset.duration);if(Number.isFinite(explicit)&&explicit>0)return roundSeconds(explicit);
 const ranges=asset.ranges||[{start:asset.start,end:asset.end}];
 const lengths=ranges.map(r=>r.start!=null&&r.end!=null?Number(r.end)-Number(r.start):NaN);
 if(lengths.length&&lengths.every(n=>Number.isFinite(n)&&n>0))return roundSeconds(lengths.reduce((n,d)=>n+d,0));
 return asset.kind==='S'?5:3;
}
