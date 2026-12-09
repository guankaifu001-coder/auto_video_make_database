"""Derive all current candidate categories from source rows, without unrelated fallback."""
import json,time
from pathlib import Path

def rebuild_recommendations(catalog):
 catalog=Path(catalog);data=json.loads((catalog/'daily-raw.json').read_text(encoding='utf-8'));rows=data['rows'];groups={}
 for row in rows:
  key=(row.get('商品ID') or row.get('商品名称'),row.get('国家站点'))
  if key not in groups or str(row.get('统计时间',''))>str(groups[key].get('统计时间','')):groups[key]=row
 datasets=[('沙发','recommend-gb-sofa.json'),('化妆台','recommend-GB-vanity.json'),('宠物用品','recommend-GB-pet.json')]
 for category,filename in datasets:
  items=[]
  for r in groups.values():
   if category not in (r.get('一级品类'),r.get('三级品类')):continue
   videos=[{'url':r.get(f'成交金额最高视频{i}'),'cover':r.get(f'视频封面{i}'),'index':i} for i in (1,2,3) if r.get(f'成交金额最高视频{i}')]
   if not videos:continue
   items.append({'productId':r.get('商品ID'),'title':r.get('商品名称'),'country':r.get('国家站点'),'category':'/'.join(str(r.get(k) or '') for k in ['一级品类','二级品类','三级品类']),'gmv':r.get('成交金额'),'price':r.get('商品价格'),'sales':r.get('销量'),'image':r.get('商品首图链接'),'listedAt':r.get('上架时间'),'date':r.get('统计时间'),'videos':videos})
  items.sort(key=lambda r:float(r.get('gmv') or 0),reverse=True)
  path=catalog/filename;temp=path.with_suffix('.tmp');temp.write_text(json.dumps({'generatedAt':time.strftime('%Y-%m-%d'),'items':items,'total':len(items),'source':'latest observation per product and site'},ensure_ascii=False,separators=(',',':')),encoding='utf-8');temp.replace(path)
