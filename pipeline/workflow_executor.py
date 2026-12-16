"""Workflow executors. External AI always uses the existing free-only Jimeng checks."""
import json,math,re,subprocess,sys,time,urllib.parse,urllib.request,os
from pathlib import Path
from pipeline.workflow_jobs import Cancelled,NeedsAttention
from pipeline import reverse_workflow as rw
ROOT=Path(__file__).resolve().parent.parent

def extract_object(text):
 decoder=json.JSONDecoder()
 for i,c in enumerate(text):
  if c!='{':continue
  try:value,_=decoder.raw_decode(text[i:])
  except ValueError:continue
  if isinstance(value,dict):return value
 raise ValueError('模型没有返回有效JSON，请在任务记录查看原文')

def free_chat(prompt,cancelled):
 from playwright.sync_api import sync_playwright
 with sync_playwright() as p:
  try:browser=p.chromium.connect_over_cdp(rw.CDP,timeout=10000)
  except Exception as e:raise NeedsAttention('请先运行“打开即梦登录”并在本机登录即梦，再重试任务') from e
  ctx=browser.contexts[0];page=ctx.new_page()
  try:
   page.goto(rw.GENERATE_URL,wait_until='domcontentloaded',timeout=60000);page.wait_for_timeout(2000)
   if not rw.login_ok(page):raise NeedsAttention('即梦尚未登录，请在本机Edge完成登录后重试')
   rw.ensure_free_model(page);chat=rw.Chat(page);before=chat.assistant_count()
   if cancelled():raise Cancelled('任务已取消')
   chat.send(prompt)
   deadline=time.monotonic()+360;last='';stable=0
   while time.monotonic()<deadline:
    if cancelled():raise Cancelled('已停止等待；已发出的免费请求可能仍在即梦运行')
    page.wait_for_timeout(2000)
    if chat.assistant_count()<=before:continue
    text=chat.last_text();stable=stable+1 if len(text)>30 and text==last else 0;last=text
    if stable>=3:return text
   raise TimeoutError('即梦返回超时，请查看即梦会话后重试')
  except RuntimeError as e:raise NeedsAttention(str(e)) from e
  finally:page.close()

class Executor:
 def __init__(self,store):
  self.store=store
  from pipeline.grok_web import GrokWeb
  self._web=GrokWeb(store)
 def web(self):return self._web
 def __call__(self,job,progress,cancelled):
  kind=job['kind'];payload=job['payload'];out=self.store.root/'outputs'/job['id'];out.mkdir(parents=True,exist_ok=True)
  if kind=='mix':
   from pipeline.segment_store import SegmentStore
   from pipeline.workflow_render import render_video
   payload=SegmentStore(self.store).mix_payload(payload)
   result=render_video(payload,out,progress,cancelled,self.store.root)
   manifest={'planId':payload['planId'],'productKey':payload['productKey'],'rows':[{k:v for k,v in s.items() if k!='mediaPath'} for s in payload['shots']],'duration':result['duration'],'audio':result['audio'],'captions':bool(payload.get('captions'))}
   (out/'mix-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
   import shutil
   folder=self.store.root/payload['plan']['relativePath']/('mix-'+job['id'][:8]);folder.mkdir(parents=True,exist_ok=True);shutil.copy2(out/'video.mp4',folder/'final.mp4');shutil.copy2(out/'mix-manifest.json',folder/'manifest.json')
   from pipeline.clip_library import ClipLibrary
   try:result['archive']=ClipLibrary(self.store).export_mix(payload['productKey'],job['id'],out)
   except OSError:result['archiveWarning']='本地视频库导出失败，成片仍可下载'
   return {**result,'method':'reviewed_segments_mix','planId':payload['planId'],'videoUrl':f'/api/output/{job["id"]}/video.mp4','subtitleUrl':f'/api/output/{job["id"]}/subtitles.srt','manifestUrl':f'/api/output/{job["id"]}/mix-manifest.json','relativePath':str(folder.relative_to(self.store.root))}
  if kind=='grok_photos':
   from pipeline.grok_photos import execute
   return execute(self,job,progress,cancelled)
  if kind=='catalog_batch':
   from pipeline.catalog_batch import execute_batch
   return execute_batch(self,job,out,progress,cancelled)
  if kind=='reverse':return self.reverse(job,out,progress,cancelled)
  if kind=='translate':return self.translate(payload,out,progress,cancelled)
  if kind=='voiceover':
   from pipeline.workflow_speech import synthesize
   return synthesize(payload,out,progress,cancelled,self.store)
  if kind=='dreamina_sync':
   import hashlib,shutil
   from PIL import Image
   from pipeline.dreamina_bridge import sync_canvas
   packet=payload.get('packet') or {}
   identity=hashlib.sha256(json.dumps(packet,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
   folder=self.store.root/'dreamina-sync'/identity;folder.mkdir(parents=True,exist_ok=True)
   def resolve_image(media_id):
    media=self.store.media(media_id)
    if not media['mime'].startswith('image/'):raise ValueError('即梦同步只接受我方图片')
    source=Path(media['path'])
    with Image.open(source) as image:
     fmt=image.format;image.verify()
    ext={'PNG':'png','JPEG':'jpg','WEBP':'webp','GIF':'gif'}.get(fmt)
    if not ext:raise ValueError('即梦同步暂不支持该图片格式')
    target=folder/(hashlib.sha256(media_id.encode()).hexdigest()+'.'+ext)
    if not target.exists():shutil.copy2(source,target)
    return target
   return sync_canvas(packet,folder,resolve_image,progress,cancelled,linked=payload.get('linked') is True)
  if kind=='script':
   from pipeline.script_task import execute_script
   return execute_script(payload,out,progress,cancelled,free_chat)
  if kind=='product_rewrite':
   from pipeline.product_rewrite import execute_rewrite
   from pipeline.rewrite_provider import RewriteProvider
   provider=RewriteProvider(self.store.root)
   return execute_rewrite(payload,out,progress,cancelled,lambda prompt,cancelled:provider.chat(prompt,cancelled,payload.get('providerFingerprint')))
  if kind=='adapt':return self.adapt(payload,out,progress,cancelled)
  if kind=='refresh':return self.refresh(payload,progress,cancelled)
  if kind=='render':
   from pipeline.workflow_render import render_video
   shots=payload.get('shots') or []
   if not shots:raise ValueError('请先准备有效的镜头列表')
   for shot in shots:
    media=self.store.media(shot.get('mediaId',''));shot['mediaPath']=media['path'];shot['kind']='image' if media['mime'].startswith('image/') else 'video'
   if payload.get('audioId'):payload['audioPath']=self.store.media(payload['audioId'])['path']
   result=render_video(payload,out,progress,cancelled,self.store.root)
   result.update(videoUrl=f'/api/output/{job["id"]}/video.mp4',subtitleUrl=f'/api/output/{job["id"]}/subtitles.srt');return result
  if kind=='generate':return self.generate(job,out,progress,cancelled)
  raise ValueError('不支持的任务类型')
 def reverse(self,job,out,progress,cancelled):
  results=[];items=job['payload'].get('items') or []
  if not items:raise ValueError('没有选择视频')
  for i,item in enumerate(items):
   if cancelled():raise Cancelled('已取消，完成的片段仍可导入')
   video_id=item.get('videoId') or rw.extract_video_id(item.get('url',''))
   if not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',video_id):raise ValueError('视频编号无效')
   # Each item gets an isolated output directory, avoiding cross-job cache contamination.
   itemdir=out/f'item-{i}';itemdir.mkdir(exist_ok=True);queue=itemdir/'queue.json';queue.write_text(json.dumps({'items':[{**item,'videoId':video_id}]},ensure_ascii=False),encoding='utf-8')
   args=[sys.executable,'-m','pipeline.workflow_reverse_item','--queue',str(queue),'--output',str(itemdir)]
   if job['kind']=='catalog_batch':args.append('--dispatch-only')
   if job.get('metered_once') and job['kind']=='catalog_batch' and len(items)==1:args.append('--metered-once')
   with (itemdir/'log.txt').open('w',encoding='utf-8') as log:
    proc=subprocess.Popen(args,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONIOENCODING':'utf-8'},creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    last_stage=''
    while proc.poll() is None:
     if job['kind']=='catalog_batch':
      phase=('已发送，正在接收即梦分镜' if (itemdir/'response.txt').exists() else
       '已发送，等待即梦提取画面与口播' if (itemdir/'submitted.json').exists() else '正在连接即梦并核对技能与费用')
      if phase!=last_stage:
       progress({'phase':phase});last_stage=phase
     if cancelled():proc.terminate();proc.wait();raise Cancelled('已取消，已经完成的结果保留')
     time.sleep(.25)
   if job['kind']=='catalog_batch' and (itemdir/'submitted.json').is_file():
    from pipeline.workflow_jobs import AwaitingReply
    raise AwaitingReply('已发送，后台将自动取回原会话')
   file=itemdir/f'{video_id}.json';row={**item,'videoId':video_id,'ok':False}
   if file.exists():
    data=json.loads(file.read_text(encoding='utf-8'));row.update(ok=bool(data.get('analysis')),analysis=data.get('analysis'),error=data.get('failed_reason',''),needs_attention=data.get('needs_attention',False));rawfile=itemdir/f'{video_id}.md';row['raw']=rawfile.read_text(encoding='utf-8') if rawfile.exists() else ''
   else:row['error']=(itemdir/'log.txt').read_text(encoding='utf-8',errors='replace')[-1500:]
   results.append(row);progress({'results':results,'message':f'反解{i+1}/{len(items)}','completed':i+1,'total':len(items)})
   if row.get('needs_attention') or any(t in row.get('error','') for t in ['免费','登录','积分','验证码']):raise NeedsAttention(row['error'])
  valid=[{'video_id':r['videoId'],'video_url':r['url'],'title':r.get('title',''),'analysis':r['analysis']} for r in results if r['ok']]
  if not valid:raise ValueError(next((r['error'][:260] for r in results if r.get('error')), '没有成功反解的视频，请检查视频链接'))
  if job['kind']=='catalog_batch':return {'results':results}
  if valid:
   batch=rw.build_batch(valid,job['payload'].get('product',''));rw.write_excel(batch,out/'analysis.xlsx')
  return {'results':results,'excelUrl':f'/api/output/{job["id"]}/analysis.xlsx' if valid else None}
 def adapt(self,payload,out,progress,cancelled):
  product=payload.get('product') or {};facts=[f for f in product.get('facts',[]) if f.get('verified') and f.get('text')]
  if not facts:raise ValueError('请先核对并勾选我方产品卖点依据')
  assets=payload.get('assets') or [];allowed={a['id']:a for a in assets}
  context={k:product.get(k) for k in ['name','size','material','storage','bed','asin','market']};context['verifiedFacts']=facts
  prompt='只根据下面已核实的我方产品资料，改编参考表达方式。不可迁移竞品功能，不能编造参数。没有钩子/收尾时不要声称原片有。返回JSON {"assets":[{"id":"原ID","adaptedText":"我方文案","adaptedVisual":"我方画面","factId":"卖点依据ID或空","notes":"缺口"}]}。这些只是待审核草稿。\n'+json.dumps({'product':context,'assets':assets},ensure_ascii=False)
  progress({'message':'等待免费模型改编','completed':0,'total':len(assets)});raw=free_chat(prompt,cancelled);(out/'reply.txt').write_text(raw,encoding='utf-8');data=extract_object(raw)
  returned=data.get('assets');fact_ids={f['id'] for f in facts}
  if not isinstance(returned,list) or not returned:raise ValueError('改编结果没有素材')
  for a in returned:
   if a.get('id') not in allowed or not a.get('adaptedText') or not a.get('adaptedVisual'):raise ValueError('改编ID或内容不完整')
   if allowed[a['id']].get('kind')=='S' and a.get('factId') not in fact_ids:raise ValueError('改编卖点没有引用已核实产品依据')
  return {'assets':returned,'raw':raw,'productRev':product.get('rev'),'assetRevs':{a['id']:a.get('rev') for a in assets},'method':'jimeng_free_text_pending_review','paidCalls':0}
 def refresh(self,payload,progress,cancelled):
  if payload.get('target')=='products':
   for module in ['pipeline.dtc_library','pipeline.dtc_export','pipeline.our_products','pipeline.cache_product_images']:
    if cancelled():raise Cancelled('更新取消')
    progress({'message':'更新我方产品资料：'+module});subprocess.run([sys.executable,'-m',module,*(['--refresh'] if module=='pipeline.dtc_library' else [])],cwd=ROOT,check=True,capture_output=True,timeout=600)
   return {'message':'产品资料已更新，请刷新页面','target':'products'}
  from connectors import kalodata
  tools=kalodata.list_tools();tools=tools if isinstance(tools,list) else tools.get('tools',[])
  found=[]
  for kind,word in [('daily','日'),('monthly','月')]:
   match=next((t for t in tools if word in t.get('description','') and 'kalodata' in (t.get('name','')+t.get('description','')).lower() and 'query' in t.get('name','')),None)
   if not match:raise NeedsAttention('无法自动识别Kalodata日/月表，请检查MCP工具说明')
   rows=[];offset=0;expected=None
   while True:
    if cancelled():raise Cancelled('同步取消，旧数据保留')
    response=kalodata.call_tool(match['name'],{'limit':5000,'offset':offset,'order_by':'统计时间','order_direction':'asc','include_total':True});value=response.get('result',response);data=json.loads(value['content'][0]['text']);chunk=data.get('rows') or [];expected=data.get('total_count',expected);rows+=chunk;progress({'message':f'同步{kind}，已读取{len(rows)}条'})
    if not chunk or len(chunk)<5000:break
    offset+=len(chunk)
    if offset>500000:raise ValueError('分页超过保护上限，旧数据未覆盖')
   if not rows:raise ValueError('MCP返回空表，未覆盖已有数据')
   if expected is not None and len(rows)!=int(expected):raise ValueError('分页记录数与MCP总数不一致，旧数据未覆盖')
   found.append((kind,{'rows':rows,'total':len(rows)}))
  # Stage complete snapshots before replacing; never publish a partial download.
  catalog=ROOT/'demo/catalog';backup=self.store.root/'catalog-backups'/str(time.time_ns());backup.mkdir(parents=True)
  import shutil
  for kind,data in found:
   target=catalog/f'{kind}-raw.json';shutil.copy2(target,backup/target.name);temp=target.with_suffix('.tmp');temp.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8');temp.replace(target)
  from demo.build_catalog import build
  build();index=catalog/'index.json';data=json.loads(index.read_text(encoding='utf-8'));data['retrieved_at']=time.strftime('%Y-%m-%d');index.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
  from pipeline.workflow_refresh import rebuild_recommendations
  rebuild_recommendations(catalog)
  return {'message':'完整商品库与同类候选已更新，请刷新页面','target':'catalog','records':sum(d['total'] for _,d in found)}
 def generate(self,job,out,progress,cancelled):
  # An explicit free provider is required. There is no silent paid API fallback.
  configfile=self.store.root/'generation-provider.json'
  if not configfile.exists():
   (out/'generation-packet.json').write_text(json.dumps(job['payload'],ensure_ascii=False,indent=2),encoding='utf-8')
   raise NeedsAttention('尚未配置可确认免费的生成接口。已保留脚本与参考图；可在即梦免费生成后，通过“回传成片”上传，或配置本地免费生成服务。')
  config=json.loads(configfile.read_text(encoding='utf-8'))
  if config.get('free') is not True:raise NeedsAttention('生成服务未明确声明免费，已停止')
  endpoint=config.get('url','');parsed=urllib.parse.urlparse(endpoint)
  if parsed.scheme!='http' or parsed.hostname not in ('127.0.0.1','localhost'):raise NeedsAttention('只自动调用明确免费的本地生成服务')
  request=urllib.request.Request(endpoint,data=json.dumps(job['payload'],ensure_ascii=False).encode(),headers={'Content-Type':'application/json'})
  with urllib.request.urlopen(request,timeout=600) as response:data=json.load(response)
  if data.get('cost',0)!=0:raise ValueError('服务返回非零费用，未继续处理')
  media_id=data.get('mediaId')
  if not media_id:raise ValueError('生成服务需返回已上传的mediaId')
  media=self.store.media(media_id)
  if not media['mime'].startswith('video/'):raise ValueError('生成结果不是视频')
  return {'mediaId':media_id,'videoUrl':'/api/media/'+media_id,'method':'local_free_generation','paidCalls':0}

 def translate(self,payload,out,progress,cancelled):
  shots=payload.get('shots') or []
  if not shots:raise ValueError('请先整合脚本')
  prompt='翻译下面脚本的标题与文案为en/fr/de/es，保持每镜顺序和产品事实，不增加参数或促销。仅返回JSON {"translations":{"en":[{"title":"...","text":"..."}],"fr":[],"de":[],"es":[]}}，每个语言数组长度必须与输入镜头数相同。\n'+json.dumps(shots,ensure_ascii=False)
  raw=free_chat(prompt,cancelled);(out/'reply.txt').write_text(raw,encoding='utf-8');data=extract_object(raw);translations=data.get('translations',{})
  for lang in ['en','fr','de','es']:
   if not isinstance(translations.get(lang),list) or len(translations[lang])!=len(shots):raise ValueError('翻译缺少语言或镜头')
   for row in translations[lang]:
    if not isinstance(row,dict) or not isinstance(row.get('title'),str) or not isinstance(row.get('text'),str) or not row['text'].strip():raise ValueError('翻译内容不完整')
  return {'translations':translations,'raw':raw,'recipeId':payload.get('recipeId'),'scriptHash':payload.get('scriptHash'),'method':'jimeng_free_translation_pending_review','paidCalls':0}
