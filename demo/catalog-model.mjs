export function entryDates(entry){return [...(entry.dates||[])].sort().reverse();}
export function needsRecordHydration(entry,date=''){return (!!date&&date!==entry.latest)||!['rank','price','image','videos','videoCovers'].every(key=>Object.hasOwn(entry,key));}
export function filterEntries(entries,filters={}){
 const words=String(filters.query||'').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return entries.map(e=>aggregateEntry(e,filters)).filter(Boolean).filter(e=>(!filters.kind||e.kind===filters.kind)&&(!filters.site||e.site===filters.site)&&(!filters.category||e.category===filters.category)&&(!filters.sub||e.sub===filters.sub)&&(!filters.leaf||e.leaf===filters.leaf)&&(!filters.date||e.dates.includes(filters.date))&&words.every(w=>`${e.name} ${e.id} ${e.brand} ${e.site} ${e.category} ${e.sub} ${e.leaf}`.toLocaleLowerCase().includes(w))).sort((a,b)=>Number(b.gmv||0)-Number(a.gmv||0)||a.key.localeCompare(b.key));
}
export function recordForEntry(rows,entry,date=entry.latest){return rows.find(r=>r['商品ID']===entry.id&&(!entry.id?r['商品名称']===entry.name:true)&&r['国家站点']===entry.site&&r['一级品类']===entry.category&&(r['二级品类']||'')===entry.sub&&(r['三级品类']||'')===entry.leaf&&r['统计时间']===date)||null;}

const sumKnown=(values)=>{const known=values.filter(v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v)));return known.length?Math.round(known.reduce((sum,v)=>sum+Number(v),0)*100)/100:null;};
export function aggregateEntry(entry,filters={}){
 if(filters.date&&entry.periods)return aggregateEntry(entry,{start:filters.date,end:filters.date});
 if(!filters.start&&!filters.end)return entry;
 const periods=(entry.periods||[]).filter(p=>(!filters.start||p[0]>=filters.start)&&(!filters.end||p[0]<=filters.end));
 if(!periods.length)return null;
 const dates=periods.map(p=>p[0]).sort();
 return {...entry,gmv:sumKnown(periods.map(p=>p[1])),sales:sumKnown(periods.map(p=>p[2])),aggregate:true,periodCount:periods.length,observationDate:dates.at(-1),periodStart:filters.start||dates[0],periodEnd:filters.end||dates.at(-1),missingGmv:periods.filter(p=>p[1]===null).length,missingSales:periods.filter(p=>p[2]===null).length};
}
export function summaryBySite(entries){const groups=new Map();for(const e of entries){if(!groups.has(e.site))groups.set(e.site,[]);groups.get(e.site).push(e);}return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([site,items])=>({site,products:items.length,gmv:sumKnown(items.map(e=>e.gmv)),sales:sumKnown(items.map(e=>e.sales))}));}
