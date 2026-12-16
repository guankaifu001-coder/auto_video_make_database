"""LAN workflow API. Persistent jobs, shared project versions and owned media delivery."""
import json,mimetypes,re,threading,urllib.parse
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from pipeline.workflow_store import WorkflowStore,Conflict
from pipeline.workflow_jobs import JobRunner
from pipeline.workflow_executor import Executor
ROOT=Path(__file__).resolve().parent.parent
STORE=WorkflowStore(ROOT/'.runtime/workflow',job_table='jobs_v4');RUNNER=JobRunner(STORE,Executor(STORE))
from pipeline.segment_store import SegmentStore
SEGMENTS=SegmentStore(STORE)
from pipeline.shared_library import SharedLibrary
LIBRARY=SharedLibrary(STORE)
from pipeline.dreamina_generation import DreaminaGeneration
DREAMINA=DreaminaGeneration(STORE)
from pipeline.grok_generation import GrokGeneration
from pipeline.grok_provider import GrokError
GROK=GrokGeneration(STORE)
from pipeline.grok_web import GrokWeb,stage_files,local_file
GROK_WEB=RUNNER.execute.web()
KINDS={'dreamina_sync','script','reverse','adapt','refresh','render','generate','translate','voiceover','mix'}
class Handler(BaseHTTPRequestHandler):
 server_version='MeiyingWorkflow/3'
 def cors(self):
  origin=self.headers.get('Origin','');p=urllib.parse.urlparse(origin)
  if p.scheme in ('http','https') and p.hostname in ('localhost','127.0.0.1',self.headers.get('Host','').split(':')[0]):
   self.send_header('Access-Control-Allow-Origin',origin);self.send_header('Vary','Origin')
  self.send_header('Access-Control-Allow-Headers','Content-Type,X-File-Name,X-File-Type')
  self.send_header('Access-Control-Allow-Methods','GET,POST,PUT,OPTIONS')
 def send(self,code,payload):
  raw=json.dumps(payload,ensure_ascii=False).encode();self.send_response(code);self.cors();self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(raw)
 def body(self):
  length=int(self.headers.get('Content-Length','0'))
  if length>40*1024*1024:raise ValueError('请求过大，请分批保存')
  return json.loads(self.rfile.read(length) or b'{}')
 def dispatch(self):
  try:self.route()
  except (BrokenPipeError,ConnectionAbortedError,ConnectionResetError):return
  except Conflict as e:self.send(409,{'ok':False,'error':str(e)})
  except KeyError as e:self.send(404,{'ok':False,'error':str(e)})
  except (ValueError,TypeError) as e:self.send(400,{'ok':False,'error':str(e)})
  except Exception as e:self.send(500,{'ok':False,'error':str(e)[:1000]})
 def do_OPTIONS(self):self.send(200,{'ok':True})
 def do_GET(self):self.dispatch()
 def do_POST(self):self.dispatch()
 def do_PUT(self):self.dispatch()
 def grok_route(self,path,method):
  # Only our local studio and same-origin local tools may operate the xAI account.
  host=self.headers.get('Host','').lower()
  origin=self.headers.get('Origin')
  if (self.client_address[0] not in ('127.0.0.1','::1') or
      not re.fullmatch(r'(localhost|127\.0\.0\.1)(:\d{1,5})?',host) or
      (origin is not None and origin!='http://'+host and origin not in ('http://localhost:3014','http://127.0.0.1:3014'))):
   return self.send(403,{'ok':False,'error':'请在本机 127.0.0.1:3014 工作台使用 Grok'})
  if method=='POST':
   if self.headers.get_content_type()!='application/json':
    return self.send(415,{'ok':False,'error':'仅接受 JSON'})
   if not 0<int(self.headers.get('Content-Length','0'))<=(250000 if path in ('/api/grok/web/prepare','/api/grok/analyze','/api/grok/web/photo-prepare','/api/grok/web/photo-check') else 65536):raise GrokError('请求大小无效')
  web_file=re.fullmatch(r'/api/grok/web/files/([a-f0-9]{32})/([a-zA-Z0-9_.-]{1,55})',path)
  if method=='GET' and web_file:
   f=local_file(STORE,web_file[1],web_file[2])
   return self.file(f,mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
  if method=='GET' and path=='/api/grok/web/linked':
   from pipeline.dreamina_return import linked_jobs
   items=[]
   for link in linked_jobs(STORE):
    p=STORE.get_job(link['id'])['payload']['packet']
    items.append(dict(id=link['id'],productKey=link['productKey'],title=p['product']['name'],
       facts=[{'id':f['id'],'text':f['text']} for f in p['product']['facts'] if f.get('verified')],language=p['language'],
       style=p.get('styleBrief',''),goal=p.get('goal',''),shots=p['shots'],images=[{'id':i['id'],'mediaId':i['mediaId'],'url':'/api/media/'+i['mediaId']} for i in p['images']]))
   return self.send(200,{'ok':True,'items':items})
  if method=='GET' and path=='/api/grok/status':
   return self.send(200,{'ok':True,**GROK.provider.status()})
  if method=='GET' and path=='/api/grok/tasks':
   plan=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get('planId',[None])[0]
   return self.send(200,{'ok':True,'tasks':GROK.list(plan)})
  if method=='POST':
   data=self.body()
   if not isinstance(data,dict):raise GrokError('无效的请求格式')
   if path in ('/api/grok/reference','/api/grok/analyze'):
    from pipeline.grok_director import prepare_reference,analyze
    try:
     if path=='/api/grok/reference':return self.send(200,{'ok':True,'packet':prepare_reference(STORE,data)})
     return self.send(200,{'ok':True,**analyze(STORE,GROK.provider,data)})
    except GrokError:raise
    except ValueError as e:raise GrokError(str(e)) from None
    except (OSError,KeyError):raise GrokError('文件不可用，请检查原片或重新提取关键帧') from None
   if path.startswith('/api/grok/web/'):
    try:
     if path.startswith('/api/grok/web/photo-'):
      from pipeline.grok_photos import handle
      return self.send(200,{'ok':True,**handle(STORE,path.split('/')[-1],data)})
     if path=='/api/grok/web/open-folder':
      from pipeline.video_package import open_package
      open_package(STORE,data.get('name'))
      return self.send(200,{'ok':True})
     if path=='/api/grok/web/prepare':return self.send(200,{'ok':True,'packet':stage_files(STORE,data)})
     if path=='/api/grok/web/open':return self.send(200,{'ok':True,'message':GROK_WEB.login()})
     if path=='/api/grok/web/fill':
      if data.get('approved') is not True:raise GrokError('请确认传入 Grok 网页的文字和商品图')
      local_file(STORE,data.get('id',''),'storyboard.txt')
      return self.send(200,{'ok':True,'message':GROK_WEB.open(data['id'])})
    except ValueError as e:raise GrokError(str(e)) from None
   if path=='/api/grok/config':
    if not isinstance(data.get('apiKey'),str):raise GrokError('请填写 xAI 密钥')
    return self.send(200,{'ok':True,**GROK.provider.verify(data['apiKey'])})
   if path=='/api/grok/verify':return self.send(200,{'ok':True,**GROK.provider.verify()})
   if path=='/api/grok/clear':
    if data.get('confirmed') is not True:raise GrokError('请确认移除本机密钥')
    return self.send(200,{'ok':True,**GROK.provider.clear()})
   if path=='/api/grok/preview':return self.send(200,{'ok':True,'quote':GROK.preview(data['settings'])})
   if path=='/api/grok/tasks':return self.send(202,{'ok':True,'task':GROK.create(data)})
   m=re.fullmatch(r'/api/grok/tasks/([0-9a-f]{32})/(refresh|resolve)',path)
   if m:return self.send(202,{'ok':True,'task':GROK.refresh(m[1]) if m[2]=='refresh' else GROK.resolve(m[1],data)})
  return self.send(404,{'ok':False,'error':'Grok 接口不存在'})
 def route(self):
  path=urllib.parse.urlparse(self.path).path;method=self.command
  if path.startswith('/api/codex/'):
   from pipeline.local_codex import handle
   return handle(self,path,method)
  if path.startswith('/api/grok/'):
   try:return self.grok_route(path,method)
   except (GrokError,Conflict):raise
   except (KeyError,ValueError,TypeError,AttributeError):raise ValueError('请检查 Grok 配置、审核稿及镜头配图') from None
   except Exception:return self.send(500,{'ok':False,'error':'Grok 服务异常，请核对本机后台与网络'})
  if path=='/api/clip-library/dreamina':
   from pipeline.dreamina_return import linked_jobs,pull_linked
   if self.client_address[0]!='127.0.0.1' or self.headers.get('Origin') not in ('http://127.0.0.1:3014','http://localhost:3014',None) or self.headers.get('Host','').split(':')[0] not in ('localhost','127.0.0.1'):
    return self.send(403,{'ok':False,'error':'请在本机同步即梦'})
   if method=='GET':return self.send(200,{'ok':True,'projects':linked_jobs(STORE)})
   if method=='POST' and self.headers.get_content_type()=='application/json':
    return self.send(200,{'ok':True,**pull_linked(STORE,self.body()['jobId'])})
   raise ValueError('请从本地视频库同步')
  if path=='/api/clip-library':
   from pipeline.clip_library import ClipLibrary
   archive=ClipLibrary(STORE)
   if method=='GET':
    from pipeline.video_package import list_packages
    local=self.client_address[0] in ('127.0.0.1','::1') and self.headers.get('Host','').split(':')[0] in ('localhost','127.0.0.1')
    items=archive.items(save=True)
    return self.send(200,{'ok':True,'items':items,'mixes':archive.mixes(items),'local':local,
        'packages':list_packages(STORE) if local else [],
        'folder':str(archive.root.resolve()) if local else '服务电脑 · 本地视频库'})
   if method=='POST':
    if self.headers.get_content_type()!='application/json':raise ValueError('仅接受 JSON')
    return self.send(201,{'ok':True,'clip':archive.add_owned(self.body())})
  if path.startswith('/api/catalog-batch'):
   from pipeline.catalog_batch import submit,browser_ready
   origin=urllib.parse.urlparse(self.headers.get('Origin',''));host=urllib.parse.urlparse('http://'+self.headers.get('Host','')).hostname
   if self.client_address[0] not in ('127.0.0.1','::1') or host not in ('localhost','127.0.0.1','::1') or (origin.hostname and origin.hostname not in ('localhost','127.0.0.1','::1')):
    return self.send(403,{'ok':False,'error':'请在工作台服务电脑上操作批量任务'})
   if method=='POST' and not self.headers.get('Content-Type','').startswith('application/json'):return self.send(415,{'ok':False,'error':'只接受 JSON 请求'})
   mp4=re.fullmatch(r'/api/catalog-batch/reference/([0-9]{10,25})',path)
   if mp4 and method=='POST':
    import tempfile
    from pipeline.reference_video import reference_file
    self.body()
    with tempfile.TemporaryDirectory(dir=STORE.root) as tmp:
     video=Path(tmp)/'reference.mp4'
     reference_file(mp4[1],video)
     return self.file(video,'video/mp4')
   repeat=re.fullmatch(r'/api/catalog-batch/([a-f0-9]{32})/api-retry',path)
   if repeat and method=='POST':
    original=STORE.get_job(repeat[1])
    if original['kind']!='catalog_batch' or not original['payload'].get('videoApi') or self.body().get('confirmVideoApi') is not True:
     raise ValueError('仅允许明确确认后重试视频 API 任务')
    job=STORE.retry_job(repeat[1],confirmed_api=True)
    return self.send(202,{'ok':True,'jobId':job['id']})
   approval=re.fullmatch(r'/api/catalog-batch/([a-f0-9]{32})/once',path)
   if approval and method=='POST':
    from pipeline.catalog_batch import authorize_one
    data=self.body()
    if data.get('confirmMeteredReverse') is not True:raise ValueError('需要确认本次积分使用')
    job=authorize_one(STORE,approval[1],data.get('videoId'))
    return self.send(202,{'ok':True,'jobId':job['id']})
   if path=='/api/catalog-batch' and method=='POST':
    job=submit(STORE,self.body());return self.send(202,{'ok':True,'jobId':job['id']})
   if path=='/api/catalog-batch/browser' and method=='POST':
    import subprocess,sys
    subprocess.Popen([sys.executable,'-m','browser.edge_launch'],cwd=ROOT,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    return self.send(202,{'ok':True})
   if path=='/api/catalog-batch' and method=='GET':
    from pipeline.video_understanding import status as video_status
    records=STORE.batch_records()
    return self.send(200,{'ok':True,'browser':browser_ready(),'records':records,'videoApi':video_status()})
  if path.startswith('/api/product-agent'):
   origin=urllib.parse.urlparse(self.headers.get('Origin',''));host=urllib.parse.urlparse('http://'+self.headers.get('Host','')).hostname
   if self.client_address[0] not in ('127.0.0.1','::1') or host not in ('localhost','127.0.0.1','::1') or (origin.hostname and origin.hostname not in ('localhost','127.0.0.1','::1')):
    return self.send(403,{'ok':False,'error':'产品脚本Agent使用公司模型账号，请在服务电脑本机操作。'})
   if method=='POST' and not self.headers.get('Content-Type','').startswith('application/json'):return self.send(415,{'ok':False,'error':'只接受JSON请求'})
   from pipeline.rewrite_provider import RewriteProvider
   provider=RewriteProvider(STORE.root)
   if path=='/api/product-agent/status' and method=='GET':return self.send(200,{'ok':True,**provider.status()})
   if path=='/api/product-agent/config' and method=='POST':return self.send(200,{'ok':True,**provider.configure(self.body())})
   if path=='/api/product-agent/tasks' and method=='POST':
    from pipeline.product_rewrite import validate_context
    data=self.body();context=data.get('context') or {};validate_context(context);status=provider.status()
    if data.get('approved') is not True:raise ValueError('请确认将本次匹配资料提交公司模型，并使用该账号的API额度')
    if not status['configured']:raise ValueError('产品脚本Agent尚未配置模型接口')
    if data.get('providerFingerprint')!=status['fingerprint']:raise ValueError('模型配置已改变，请刷新后重新确认')
    key=data.get('idempotencyKey')
    if not isinstance(key,str) or not 1<=len(key)<=150:raise ValueError('缺少有效任务编号')
    payload={'context':context,'providerFingerprint':status['fingerprint'],'model':status['model']}
    job=STORE.create_job('product_rewrite',payload,key);return self.send(202,{'ok':True,'job':job})
   raise KeyError('产品Agent接口不存在')
  if path.startswith('/api/dreamina/generation'):
   # An anonymous LAN viewer must never spend the service owner's CLI credits.
   origin=urllib.parse.urlparse(self.headers.get('Origin',''))
   host=urllib.parse.urlparse('http://'+self.headers.get('Host','')).hostname
   if self.client_address[0] not in ('127.0.0.1','::1') or host not in ('localhost','127.0.0.1','::1') or (origin.hostname and origin.hostname not in ('localhost','127.0.0.1','::1')):
    return self.send(403,{'ok':False,'error':'即梦生成使用本机登录账号，请在服务电脑使用127.0.0.1或localhost打开工作台。'})
   if method=='POST' and not self.headers.get('Content-Type','').startswith('application/json'):
    return self.send(415,{'ok':False,'error':'即梦生成操作只接受JSON请求。'})
   if path=='/api/dreamina/generation/models' and method=='GET':return self.send(200,{'ok':True,'models':DREAMINA.catalog()})
   if path=='/api/dreamina/generation/tasks':
    if method=='GET':return self.send(200,{'ok':True,'tasks':DREAMINA.list()})
    if method=='POST':
     data=self.body();return self.send(202,{'ok':True,'task':DREAMINA.create(data.get('settings',{}),data.get('idempotencyKey',''))})
   match=re.fullmatch(r'/api/dreamina/generation/tasks/([a-f0-9]{32})(?:/(submit|refresh|attach))?',path)
   if match:
    tid,action=match.groups()
    if method=='GET' and not action:return self.send(200,{'ok':True,'task':DREAMINA.get(tid)})
    if method=='POST' and action:
     data=self.body()
     task=DREAMINA.submit(tid,data) if action=='submit' else DREAMINA.refresh(tid) if action=='refresh' else DREAMINA.attach(tid)
     return self.send(202,{'ok':True,'task':task})
   raise KeyError('即梦生成接口不存在')
  if path=='/api/library/assets':
   if method=='GET':
    query=urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
    assets=LIBRARY.list(include_deleted=query.get('includeDeleted')==['1'])
    if query.get('view')==['references']:
     # Picker needs the segment and its provenance, never the full raw analysis per segment.
     assets=[{**a,'payload':{k:a['payload'].get(k) for k in ('source','asset')}} for a in assets
             if a['type']=='reference' and a['payload'].get('asset')]
    return self.send(200,{'ok':True,'assets':assets})
   if method=='POST':return self.send(200,{'ok':True,**LIBRARY.publish(self.body().get('assets'))})
  library_edit=re.fullmatch(r'/api/library/assets/(LIB-[A-Za-z0-9-]{1,100})/edit',path)
  if library_edit and method=='POST':
   data=self.body();return self.send(200,{'ok':True,**LIBRARY.edit(library_edit[1],data.get('changes'),data.get('expectedRevision'))})
  library_use=re.fullmatch(r'/api/library/assets/(LIB-[A-Za-z0-9-]{1,100})/(use|unuse|trash|restore)',path)
  if library_use and method=='POST':
   result=getattr(LIBRARY,library_use[2])(library_use[1]) if library_use[2] in ('trash','restore') else getattr(LIBRARY,library_use[2])(library_use[1],self.body().get('owner'))
   return self.send(200,{'ok':True,**result})
  if path=='/api/dreamina/status' and method=='GET':
   from pipeline.dreamina_bridge import connection_status
   return self.send(200,{'ok':True,**connection_status()})
  if path=='/api/health':
   if method!='GET':raise ValueError('只支持读取')
   return self.send(200,{'ok':True,'version':3,'queue':'serial','storage':'sqlite','generation':'free_local_provider_or_return_upload','paidFallback':False,'durationPolicy':'from-reviewed-segments','workerProtocol':4,'studioRelease':'20261216-audit-1','grokWebReverse':True})
  if path=='/api/segment-plans':
   if method=='POST':return self.send(201,{'ok':True,'plan':SEGMENTS.create_plan(self.body())})
   if method=='GET':return self.send(200,{'ok':True,'plans':SEGMENTS.list_plans(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get('productKey',[None])[0])})
  m=re.fullmatch(r'/api/segment-plans/([a-f0-9]{32})(?:/(manifest\.json|generation-package\.zip))?',path)
  if m and method=='GET':
   if m[2]:return self.file(SEGMENTS.output_file(m[1],m[2]),'application/zip' if m[2].endswith('.zip') else 'application/json')
   return self.send(200,{'ok':True,'plan':SEGMENTS.plan(m[1])})
  m=re.fullmatch(r'/api/segments/([a-f0-9]{32})/versions',path)
  if m and method=='POST':return self.send(201,{'ok':True,'clip':SEGMENTS.add_clip(m[1],self.body().get('mediaId',''))})
  m=re.fullmatch(r'/api/clips/([a-f0-9]{32})/(review|video\.mp4)',path)
  if m:
   if m[2]=='review' and method=='POST':
    data=self.body();return self.send(200,{'ok':True,'clip':SEGMENTS.review_clip(m[1],data.get('reviewed'),data.get('note',''))})
   if m[2]=='video.mp4' and method=='GET':return self.file(Path(SEGMENTS.clip(m[1])['path']),'video/mp4')
  if path=='/api/voices' and method=='GET':
   from pipeline.workflow_speech import voices
   return self.send(200,{'ok':True,'voices':voices()})
  if path=='/api/jobs' and method=='GET':return self.send(200,{'ok':True,'jobs':STORE.list_jobs()})
  if path in ('/api/jobs','/api/reverse') and method=='POST':
   data=self.body();kind=data.get('kind','reverse') if path=='/api/jobs' else 'reverse';payload=data.get('payload',{}) if path=='/api/jobs' else {'items':data.get('urls'),'product':data.get('product')}
   if kind not in KINDS:raise ValueError('任务类型无效')
   if kind=='reverse' and (not isinstance(payload.get('items'),list) or not 1<=len(payload['items'])<=100):raise ValueError('请选择1至100条视频')
   job=STORE.create_job(kind,payload,data.get('idempotencyKey'));return self.send(202,{'ok':True,'job':job,'jobId':job['id']})
  m=re.fullmatch(r'/api/(?:job|jobs)/([a-f0-9]{32})(?:/(cancel|retry))?',path)
  if m:
   jid,action=m.groups()
   if method=='GET':
    job=STORE.get_job(jid);return self.send(200,{'ok':True,**job,'job':job,'results':job['result'].get('results') or job['partial'].get('results') or []})
   if method=='POST' and action in ('cancel','retry'):
    original=STORE.get_job(jid)
    if original['kind']=='product_rewrite' or original['payload'].get('provider')=='grok-web' or original['kind']=='grok_photos':
     if action=='retry' and original['kind']=='product_rewrite':raise ValueError('模型任务不自动重试；请在产品Agent面板重新核对并提交')
     origin=urllib.parse.urlparse(self.headers.get('Origin',''));host=urllib.parse.urlparse('http://'+self.headers.get('Host','')).hostname
     if self.client_address[0] not in ('127.0.0.1','::1') or host not in ('localhost','127.0.0.1','::1') or (origin.hostname and origin.hostname not in ('localhost','127.0.0.1','::1')):return self.send(403,{'ok':False,'error':'请在本机工作台管理模型任务'})
    job=STORE.cancel_job(jid) if action=='cancel' else STORE.retry_job(jid)
    if action=='cancel' and original['status'] in ('running','waiting_reply') and (original['payload'].get('provider')=='grok-web' or original['kind']=='grok_photos'):
     GROK_WEB.cancel_tracking(original)
    return self.send(200,{'ok':True,'job':job})
  if path=='/api/product-context' and method=='POST':
   data=self.body();code=data.get('code','')
   if not code or len(code)>100:raise ValueError('请先选择我方产品')
   from connectors import kb
   product=kb.product(code)
   if not product:raise ValueError('美鹰知识库没有该产品，不以其他产品补位')
   return self.send(200,{'ok':True,'product':product,'sources':kb.sources(code)})
  if path=='/api/projects' and method=='GET':return self.send(200,{'ok':True,'projects':STORE.list_projects()})
  m=re.fullmatch(r'/api/projects/([A-Za-z0-9_-]{1,100})',path)
  if m:
   if method=='GET':return self.send(200,{'ok':True,'project':STORE.get_project(m[1])})
   if method=='PUT':
    data=self.body();return self.send(200,{'ok':True,'project':STORE.save_project(m[1],data['state'],data.get('revision',0))})
  if path=='/api/media' and method=='POST':
   length=int(self.headers.get('Content-Length','0'));mime=self.headers.get('X-File-Type') or self.headers.get('Content-Type','')
   if not 0<length<=200*1024*1024 or not re.match(r'^(image|video|audio)/',mime):raise ValueError('只接收200MB以内的图片/视频/音频')
   media=STORE.add_media(urllib.parse.unquote(self.headers.get('X-File-Name','media')),mime,self.rfile.read(length));return self.send(201,{'ok':True,'media':media})
  m=re.fullmatch(r'/api/media/([a-f0-9]{64})',path)
  if m and method=='GET':
   media=STORE.media(m[1]);return self.file(Path(media['path']),media['mime'])
  m=re.fullmatch(r'/api/output/([a-f0-9]{32})/(video\.mp4|subtitles\.srt|analysis\.xlsx|reply\.txt|generation-packet\.json|mix-manifest\.json)',path)
  if m and method=='GET':return self.file(STORE.root/'outputs'/m[1]/m[2],mimetypes.guess_type(m[2])[0] or 'application/octet-stream')
  if path=='/api/open-jimeng' and method=='POST':
   import subprocess,sys
   subprocess.Popen([sys.executable,'-m','browser.edge_launch'],cwd=ROOT,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0));return self.send(200,{'ok':True,'message':'已在服务电脑打开即梦，请完成登录'})
  raise KeyError('接口不存在')
 def file(self,path,mime):
  if not path.is_file():raise KeyError('文件不存在')
  size=path.stat().st_size;start,end=0,size-1;r=self.headers.get('Range','');m=re.fullmatch(r'bytes=(\d+)-(\d*)',r)
  if m:start=int(m[1]);end=min(int(m[2]) if m[2] else end,end)
  if start>end or start>=size:self.send_error(416);return
  self.send_response(206 if m else 200)
  if urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get('download')==['1']:self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+urllib.parse.quote(path.name))
  self.cors();self.send_header('Content-Type',mime);self.send_header('Accept-Ranges','bytes');self.send_header('Content-Length',str(end-start+1))
  if m:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
  self.end_headers()
  try:
   with path.open('rb') as f:
    f.seek(start);remaining=end-start+1
    while remaining:
     chunk=f.read(min(1024*1024,remaining));self.wfile.write(chunk);remaining-=len(chunk)
  except (BrokenPipeError,ConnectionResetError):pass
 def log_message(self,fmt,*args):pass

def main():
 import argparse
 ap=argparse.ArgumentParser();ap.add_argument('--host',default='0.0.0.0');ap.add_argument('--port',type=int,default=3015);args=ap.parse_args()
 from pipeline.worker_lock import WorkerLock
 with WorkerLock(STORE.root/(STORE.job_table+'-worker.lock')):
  server=ThreadingHTTPServer((args.host,args.port),Handler)
  try:
   RUNNER.start();DREAMINA.start_observer();GROK.start_observer();server.serve_forever()
  finally:RUNNER.stop();DREAMINA.stop_observer();GROK.stop_observer();server.server_close()
if __name__=='__main__':main()
