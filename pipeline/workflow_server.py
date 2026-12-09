"""LAN workflow API. Persistent jobs, shared project versions and owned media delivery."""
import json,mimetypes,re,threading,urllib.parse
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from pipeline.workflow_store import WorkflowStore,Conflict
from pipeline.workflow_jobs import JobRunner
from pipeline.workflow_executor import Executor
ROOT=Path(__file__).resolve().parent.parent
STORE=WorkflowStore(ROOT/'.runtime/workflow');RUNNER=JobRunner(STORE,Executor(STORE))
from pipeline.segment_store import SegmentStore
SEGMENTS=SegmentStore(STORE)
KINDS={'reverse','adapt','refresh','render','generate','translate','voiceover','mix'}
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
  except Conflict as e:self.send(409,{'ok':False,'error':str(e)})
  except KeyError as e:self.send(404,{'ok':False,'error':str(e)})
  except (ValueError,TypeError) as e:self.send(400,{'ok':False,'error':str(e)})
  except Exception as e:self.send(500,{'ok':False,'error':str(e)[:1000]})
 def do_OPTIONS(self):self.send(200,{'ok':True})
 def do_GET(self):self.dispatch()
 def do_POST(self):self.dispatch()
 def do_PUT(self):self.dispatch()
 def route(self):
  path=urllib.parse.urlparse(self.path).path;method=self.command
  if path=='/api/health':
   if method!='GET':raise ValueError('只支持读取')
   return self.send(200,{'ok':True,'version':3,'queue':'serial','storage':'sqlite','generation':'free_local_provider_or_return_upload','paidFallback':False,'durationPolicy':'from-reviewed-segments'})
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
    job=STORE.cancel_job(jid) if action=='cancel' else STORE.retry_job(jid);return self.send(200,{'ok':True,'job':job})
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
 ap=argparse.ArgumentParser();ap.add_argument('--host',default='0.0.0.0');ap.add_argument('--port',type=int,default=3015);args=ap.parse_args();RUNNER.start()
 try:ThreadingHTTPServer((args.host,args.port),Handler).serve_forever()
 finally:RUNNER.stop()
if __name__=='__main__':main()
