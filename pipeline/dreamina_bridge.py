"""Typed Dreamina CLI bridge: publish reviewed scripts and owned images, no generation."""
import hashlib,json,math,os,re,shutil,subprocess,tempfile,time,uuid
from pathlib import Path
from pipeline.workflow_jobs import Cancelled,NeedsAttention

def cli_path():
 configured=os.environ.get('DREAMINA_CLI','')
 candidates=[configured,shutil.which('dreamina-canvas') or '',str(Path.home()/'bin'/'dreamina-canvas.exe'),str(Path.home()/'bin'/'dreamina-canvas')]
 for candidate in candidates:
  if candidate and Path(candidate).is_file():return candidate
 raise NeedsAttention('未找到即梦CLI，请在工作台服务电脑安装，或设置DREAMINA_CLI完整路径')

def canvas_name(packet):
 # Use a short display name, never the entire marketplace listing title.
 product=packet['product']
 def clean(value):
  return re.sub(r'[^a-zA-Z0-9]+','',str(value or ''))
 code=clean(product.get('asin') or product.get('sku'))[:14] or 'Studio'
 market=clean(product.get('market'))[:4]
 revision=clean(packet.get('requestId'))[-8:]
 return ' '.join(filter(None,[code,market,revision]))

def read_cli_receipt(args,returncode,stdout,stderr):
 # CLI 1.5 writes the JSON error envelope to stderr on non-zero exit.
 def envelope(raw):
  text=raw.decode('utf-8-sig','replace').strip()
  for part in [text,*reversed(text.splitlines())]:
   try:obj=json.loads(part)
   except ValueError:continue
   if isinstance(obj,dict) and isinstance(obj.get('ok'),bool):return obj
  return None
 action={('canvas','create'):'创建画布',('resource','upload'):'上传素材',('node','create'):'创建节点',
         ('node','quote'):'查询报价',('node','run'):'提交生成',('auth','account'):'检查登录'}.get(tuple(args[:2]),'执行操作')
 receipt=envelope(stdout)
 if returncode or not receipt:
  failure=envelope(stderr)
  if failure and not failure['ok']:receipt=failure
 if not receipt or (returncode and receipt['ok']):
  raise NeedsAttention(f'即梦{action}未收到可识别的回执（退出码 {returncode}），请先查询原任务状态。')
 if not receipt['ok']:
  error=receipt.get('error') or {}
  code=error.get('code',returncode)
  details='；'.join(str(d.get('detail','')) for d in error.get('diagnostics') or [] if isinstance(d,dict))
  message=details or str(error.get('message') or '执行失败')
  if message=='The request parameters are invalid.':
   message='请求参数无效，请核对画布名称与编号' if action=='创建画布' else '请求参数无效'
  message=re.sub(r'https?://\S+|(?i:bearer)\s+\S+|sk-[A-Za-z0-9_-]+','[已隐藏]',message)
  rid=(receipt.get('meta') or {}).get('requestId','')
  ref=' · 请求编号 '+rid if isinstance(rid,str) and re.fullmatch(r'[A-Za-z0-9_-]{1,100}',rid) else ''
  raise NeedsAttention(f'即梦{action}失败（错误码 {code}） · {message[:480]}{ref}')
 return receipt.get('data',{})

def run_cli(args,cancelled=lambda:False):
 with tempfile.TemporaryFile() as stdout,tempfile.TemporaryFile() as stderr:
  process=subprocess.Popen([cli_path(),*map(str,args),'--format','json','--non-interactive'],stdout=stdout,stderr=stderr,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  deadline=time.monotonic()+180
  while process.poll() is None:
   if cancelled() or time.monotonic()>deadline:
    process.terminate();process.wait(timeout=10)
    if cancelled():raise Cancelled('即梦同步已停止，已完成的画布内容保留')
    raise NeedsAttention('即梦CLI响应超时，已保留同步记录，请重试恢复')
   time.sleep(.1)
  stdout.seek(0);stderr.seek(0)
  return read_cli_receipt(args,process.returncode,stdout.read(),stderr.read())

def connection_status():
 try:
  cli_path();account=run_cli(['auth','account'])
  return {'available':True,'authenticated':True,'displayName':account.get('displayName',''),'availableCredits':account.get('availableCredits'),'capabilities':{'canvasSync':True,'videoGeneration':True,'reverseAnalysis':False,'scriptGeneration':False},'message':'CLI已连接；可同步脚本和图片，拆解与写脚本仍使用现有交接路径'}
 except (NeedsAttention,OSError) as e:return {'available':False,'authenticated':False,'message':str(e)}

def stable_node(value):
 alphabet='0123456789abcdefghjkmnpqrstvwxyz';number=int(hashlib.sha256(value.encode()).hexdigest()[:13],16)>>2
 return 'node_'+''.join(alphabet[(number>>(5*i))&31] for i in reversed(range(10)))

def validate_packet(p):
 if p.get('schema')!='meiying-generation-package-v1' or p.get('status')!='reviewed_handoff' or not p.get('review',{}).get('fingerprint') or p.get('issues'):
  raise ValueError('请先完成脚本审阅确认，再同步到即梦')
 if not p.get('requestId') or not p.get('productKey'):raise ValueError('缺少商品或脚本身份')
 images=p.get('images') or [];shots=p.get('shots') or [];facts=p.get('product',{}).get('facts') or []
 if not 1<=len(images)<=50 or not 3<=len(shots)<=100:raise ValueError('请选择1至50张图片和3至100个镜头')
 image_ids={i['id'] for i in images};fact_ids={f['id'] for f in facts if f.get('verified')}
 if len(image_ids)!=len(images) or any(not i.get('mediaId') for i in images):raise ValueError('图片重复或尚未上传到工作台')
 if not facts or len(fact_ids)!=len(facts):raise ValueError('卖点尚未核实')
 if shots[0].get('kind')!='H' or shots[-1].get('kind')!='C':raise ValueError('请保留钩子与收尾')
 ids=set()
 for shot in shots:
  duration=shot.get('duration')
  if not shot.get('id') or shot['id'] in ids:raise ValueError('镜头编号重复或缺失')
  ids.add(shot['id'])
  if shot.get('kind') not in ('H','S','C') or shot.get('blockers') or not shot.get('visual') or not isinstance(duration,(int,float)) or not math.isfinite(duration) or duration<=0:raise ValueError('镜头尚未完整审阅')
  if not shot.get('imageIds') or set(shot['imageIds'])-image_ids:raise ValueError('镜头配图无效')
  if set(shot.get('factIds',[]))-fact_ids or (shot['kind']=='S' and not shot.get('factIds')):raise ValueError('镜头卖点无效')
 for f in fact_ids:
  if not any(s['kind']=='S' and f in s.get('factIds',[]) for s in shots):raise ValueError('镜头遗漏我方卖点')

def sync_canvas(packet,folder,resolve_image,progress,cancelled,cli=run_cli,*,linked=False):
 validate_packet(packet);folder=Path(folder);folder.mkdir(parents=True,exist_ok=True)
 files={i['id']:Path(resolve_image(i['mediaId'])) for i in packet['images']}
 if any(not p.is_file() for p in files.values()):raise ValueError('产品图片文件缺失，未创建即梦画布')
 file=folder/'receipt.json';journal=json.loads(file.read_text(encoding='utf-8')) if file.exists() else {'steps':{}}
 identity=hashlib.sha256(json.dumps(packet,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
 if journal.get('identity',identity)!=identity:raise ValueError('同步快照变化，不能复用旧任务记录')
 if journal.get('result',{}).get('linked'):return journal['result']
 journal['identity']=identity
 def save():
  temp=file.with_suffix('.tmp');temp.write_text(json.dumps(journal,ensure_ascii=False,indent=2),encoding='utf-8');temp.replace(file)
 def step(name,args):
  if cancelled():raise Cancelled('已停止即梦同步，已完成内容保留')
  if name not in journal['steps']:
   progress({'message':'同步即梦：'+name,'project':journal.get('project')})
   journal['steps'][name]=cli(args,cancelled);save()
  return journal['steps'][name]
 project_id=str(uuid.uuid5(uuid.NAMESPACE_URL,'meiying-dreamina-'+identity))
 project=step('画布',['canvas','create',canvas_name(packet),'--project-id',project_id]).get('project') or {}
 if project.get('projectId')!=project_id:
  raise NeedsAttention('即梦画布编号与本次同步任务不匹配，已停止上传。')
 journal['project']=project;save();pid=project['projectId']
 for index,image in enumerate(packet['images']):
  iid=image['id'];rid=str(uuid.uuid5(uuid.NAMESPACE_URL,identity+'image'+iid))
  resource=step('图片上传 '+iid,['resource','upload','--project-id',pid,'--file',files[iid],'--type','image','--resource-id',rid,'--name',iid,'--import-kind','local_upload'])
  step('图片节点 '+iid,['node','create','image','--project-id',pid,'--node-id',stable_node(identity+iid),'--update-id',str(uuid.uuid5(uuid.NAMESPACE_URL,identity+iid+'update')),'--submit-id',str(uuid.uuid5(uuid.NAMESPACE_URL,identity+iid+'import')),'--resource-id',resource['resourceId'],'--import-kind','local_upload','--title','我方产品图 '+iid,'--x',0,'--y',index*400])
 for index,shot in enumerate(packet['shots']):
  text='\n\n'.join([f"## {shot['id']} · {shot['title']} · {shot['duration']}秒",'画面：'+shot['visual'],'文案：'+shot.get('text',''),'我方配图：'+', '.join(shot['imageIds']),'我方卖点：'+', '.join(shot.get('factIds',[])),'参考片段：'+', '.join(shot.get('referenceIds',[])),'本节点仅保存已审阅脚本，未生成视频。'])
  step('脚本 '+shot['id'],['node','create','text','--project-id',pid,'--node-id',stable_node(identity+'shot'+shot['id']),'--update-id',str(uuid.uuid5(uuid.NAMESPACE_URL,identity+shot['id']+'text')),'--title',shot['id']+' · '+shot['title'],'--text',text,'--x',500+index*450,'--y',0])
 result={'projectId':pid,'webUrl':project.get('webUrl',''),'imageCount':len(packet['images']),'scriptCount':len(packet['shots']),'generated':False,'method':'dreamina_cli_canvas_sync','requestId':packet['requestId']}
 if linked:
  from pipeline.dreamina_canvas_flow import link_canvas
  result.update(link_canvas(packet,identity,pid,step,cli,progress,cancelled))
 journal['result']=result;save();return result
