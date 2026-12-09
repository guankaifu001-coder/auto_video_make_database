"""Cache exact DTC variant main images for same-origin LAN display; no login data is exported."""
import hashlib,io,json,sys,urllib.parse,urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
from connectors import dtc

def main():
 source=ROOT/'demo/catalog/our-products.json';folder=ROOT/'demo/catalog/product-images';folder.mkdir(exist_ok=True)
 manifest=folder.parent/'product-images.json'
 index=json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else {}
 data=json.loads(source.read_text(encoding='utf-8'))
 urls=list(dict.fromkeys(v['images'][0] for c in data['categories'] for s in c['spus'] for v in s['versions'] if v.get('images') and isinstance(v['images'][0],str)))
 opener=dtc.login();host=urllib.parse.urlparse(dtc.BASE).netloc
 def cache(url):
  if urllib.parse.urlparse(url).netloc!=host:return url,None
  name=hashlib.sha256(url.encode()).hexdigest()[:24]+'.webp';target=folder/name
  try:
   if not target.exists():
    request=urllib.request.Request(urllib.parse.quote(url,safe=':/,()'),headers=dtc._headers())
    with opener.open(request,timeout=20) as response:raw=response.read(12*1024*1024)
    image=Image.open(io.BytesIO(raw));image.thumbnail((640,640));image.convert('RGB').save(target,'WEBP',quality=85)
   return url,'catalog/product-images/'+name
  except Exception:return url,None
 with ThreadPoolExecutor(max_workers=4) as executor:
  results=list(executor.map(cache,urls))
 for url,value in results:
  if value:index[url]=value
 temp=manifest.with_suffix('.tmp');temp.write_text(json.dumps(index,ensure_ascii=False,separators=(',',':')),encoding='utf-8');temp.replace(manifest)
 print(json.dumps({'requested':len(urls),'cached':sum(value is not None for _,value in results),'failed':sum(value is None for _,value in results)}))
if __name__=='__main__':main()
