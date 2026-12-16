"""Versioned product clips: immutable plans, explicit review and real files."""
import json,hashlib,re,time,uuid,shutil,subprocess,math,zipfile
from pathlib import Path
from pipeline.workflow_render import encoder

def digest(x):return hashlib.sha256(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
def safe_name(x):return re.sub(r'[^A-Za-z0-9_-]','_',str(x))[:70] or 'product'
def number(x):
 if isinstance(x,bool):raise ValueError('时间必须为有效数字')
 try:v=float(x)
 except (TypeError,ValueError):raise ValueError('时间必须为有效数字')
 if not math.isfinite(v):raise ValueError('时间必须为有效数字')
 return v

def probe_video(path):
 r=subprocess.run([encoder(),'-hide_banner','-i',str(path)],capture_output=True,timeout=25,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 text=r.stderr.decode('utf-8',errors='replace');d=re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)',text);v=re.search(r'Video: [^\n]*?\b(\d{2,5})x(\d{2,5})\b',text)
 if not d or not v:raise ValueError('文件不是可读取的视频，无法确认时长和尺寸')
 duration=int(d[1])*3600+int(d[2])*60+float(d[3]);width,height=int(v[1]),int(v[2])
 if not math.isfinite(duration) or duration<=0:raise ValueError('视频时长必须为有效正数')
 return {'duration':duration,'width':width,'height':height,'hasAudio':'Audio:' in text}

class SegmentStore:
 def __init__(self,store):
  self.store=store;self.root=store.root
  with store.connect() as c:c.executescript('''CREATE TABLE IF NOT EXISTS segment_plans(id TEXT PRIMARY KEY,product_key TEXT,payload TEXT,segments TEXT,path TEXT,created REAL);
CREATE TABLE IF NOT EXISTS segment_units(id TEXT PRIMARY KEY,product_key TEXT,kind TEXT,code TEXT,data TEXT,path TEXT,created REAL,UNIQUE(product_key,kind,code));
CREATE TABLE IF NOT EXISTS segment_clips(id TEXT PRIMARY KEY,segment_id TEXT,version INTEGER,media_id TEXT,path TEXT,metadata TEXT,reviewed INTEGER DEFAULT 0,review_note TEXT DEFAULT '',created REAL,UNIQUE(segment_id,version));''')
 def create_plan(self,p):
  ctx=p.get('context') or {};product=ctx.get('product') or {};key=ctx.get('productKey');parts=ctx.get('parts') or [];rows=p.get('rows') or []
  identity=product.get('asin') or product.get('sku') or product.get('name')
  if not identity or not key or json.loads(key)!=[identity,product.get('site','')]:raise ValueError('商品身份与ASIN/站点不一致')
  if p.get('reviewed') is not True or not p.get('style','').strip():raise ValueError('先审核最终剧本及统一视觉规则')
  if not 1<=len(rows)<=20 or len(parts)!=len(rows):raise ValueError('需要1至20个已审核片段')
  if not re.fullmatch('H*S+C*' if ctx.get('schema')=='canvas-production-v1' else 'HS+C',''.join(str(r.get('kind')) for r in rows)) or any(r.get('kind') not in ('H','S','C') for r in rows):raise ValueError('片段应按钩子、卖点、收尾排布')
  facts={f['id'] for f in product.get('verifiedFacts',[]) if f.get('text')};total=0;clean=[];seen=set()
  for row,part in zip(rows,parts):
   if row.get('assetId')!=part.get('assetId') or row.get('kind')!=part.get('kind') or row['assetId'] in seen:raise ValueError('片段身份或顺序不一致')
   seen.add(row['assetId']);duration=number(row.get('duration'));total+=duration
   if duration<=0 or abs(duration-number(part.get('duration')))>.01:raise ValueError('片段时长与审核剧本不一致')
   if row.get('reviewed') is not True or row.get('blockers'):raise ValueError('片段未审核或存在未解决阻塞')
   ids=row.get('factIds',[])
   if not isinstance(ids,list) or any(i not in facts for i in ids) or row['kind']=='S' and not ids:raise ValueError('卖点引用的商品依据无效')
   if re.fullmatch(r'(无法确认|待适配|待填写)[。.!！]?',row.get('text','').strip()):raise ValueError('我方文案不能是无法确认等占位内容')
   if not row.get('visual','').strip() or not row.get('prompt','').strip() or not row.get('title','').strip():raise ValueError('缺少我方片段画面或生成指令')
   clean.append({k:row.get(k) for k in ['assetId','kind','title','text','visual','factIds','duration','prompt']})
  if ctx.get('adaptation')=='B' and (not 15<=total<=60 or any(r['duration']>15 for r in clean)):raise ValueError('成片需15至60秒，单段最多15秒')
  if not math.isfinite(total) or total<=0:raise ValueError('审核组合总时长必须为有效正数')
  pid=digest({'context':ctx,'style':p['style'],'rows':clean})[:32];product_folder=self.root/'products'/(safe_name(identity)+'_'+safe_name(product.get('site',''))+'_'+digest(key)[:8]);now=time.time();segments=[]
  with self.store.connect() as c:
   c.execute('BEGIN IMMEDIATE')
   for row in clean:
    content={k:row[k] for k in ['kind','title','text','visual','factIds','duration','prompt']};content.update(product=product,productRev=ctx.get('productRev'),style=p['style'])
    sid=digest({'productKey':key,'content':content})[:32];existing=c.execute('SELECT * FROM segment_units WHERE id=?',(sid,)).fetchone()
    if existing:code=existing['code'];folder=Path(existing['path'])
    else:
     n=c.execute('SELECT count(*) FROM segment_units WHERE product_key=? AND kind=?',(key,row['kind'])).fetchone()[0]+1;code=row['kind']+str(n).zfill(3);folder=product_folder/code;folder.mkdir(parents=True,exist_ok=True)
     c.execute('INSERT INTO segment_units VALUES(?,?,?,?,?,?,?)',(sid,key,row['kind'],code,json.dumps(content,ensure_ascii=False),str(folder),now))
     (folder/'prompt.txt').write_text(row['prompt'],encoding='utf-8');(folder/'segment.json').write_text(json.dumps(content,ensure_ascii=False,indent=2),encoding='utf-8')
    segments.append({**row,'id':sid,'code':code,'relativePath':str(folder.relative_to(self.root))})
   folder=product_folder/'combinations'/pid;folder.mkdir(parents=True,exist_ok=True)
   c.execute('INSERT OR IGNORE INTO segment_plans VALUES(?,?,?,?,?,?)',(pid,key,json.dumps(p,ensure_ascii=False),json.dumps(segments,ensure_ascii=False),str(folder),now))
  (folder/'manifest.json').write_text(json.dumps({'id':pid,'productKey':key,'context':ctx,'style':p['style'],'review':{'approvedAt':p.get('approvedAt'),'rows':p['rows']},'segments':segments},ensure_ascii=False,indent=2),encoding='utf-8')
  with zipfile.ZipFile(folder/'generation-package.zip','w',zipfile.ZIP_DEFLATED) as z:
   z.write(folder/'manifest.json','manifest.json')
   for segment in segments:z.writestr(segment['code']+'-prompt.txt',segment['prompt'])
  return self.plan(pid)
 def plan(self,pid):
  with self.store.connect() as c:r=c.execute('SELECT * FROM segment_plans WHERE id=?',(pid,)).fetchone()
  if not r:raise KeyError('分段剧本不存在')
  result={'id':r['id'],'productKey':r['product_key'],'context':json.loads(r['payload'])['context'],'style':json.loads(r['payload'])['style'],'relativePath':str(Path(r['path']).relative_to(self.root)),'segments':json.loads(r['segments'])}
  for s in result['segments']:s['versions']=self.list_clips(s['id'])
  return result
 def list_plans(self,key=None):
  with self.store.connect() as c:rows=c.execute('SELECT id FROM segment_plans '+('WHERE product_key=? ' if key else '')+'ORDER BY created DESC LIMIT 100',((key,) if key else ())).fetchall()
  return [self.plan(r['id']) for r in rows]
 def unit(self,sid):
  with self.store.connect() as c:r=c.execute('SELECT * FROM segment_units WHERE id=?',(sid,)).fetchone()
  if not r:raise KeyError('片段不存在')
  return dict(r)
 def list_clips(self,sid):
  with self.store.connect() as c:rows=c.execute('SELECT * FROM segment_clips WHERE segment_id=? ORDER BY version DESC',(sid,)).fetchall()
  return [self.clip(r['id']) for r in rows]
 def clip(self,cid):
  with self.store.connect() as c:r=c.execute('SELECT * FROM segment_clips WHERE id=?',(cid,)).fetchone()
  if not r:raise KeyError('视频版本不存在')
  return {'id':r['id'],'segmentId':r['segment_id'],'version':r['version'],'mediaId':r['media_id'],'path':r['path'],'metadata':json.loads(r['metadata']),'reviewed':bool(r['reviewed']),'reviewNote':r['review_note'],'url':'/api/clips/'+r['id']+'/video.mp4','relativePath':str(Path(r['path']).relative_to(self.root))}
 def add_clip(self,sid,mid):
  unit=self.unit(sid);media=self.store.media(mid)
  if not media['mime'].startswith('video/'):raise ValueError('片段只接收视频文件')
  metadata=probe_video(media['path']);now=time.time();cid=uuid.uuid4().hex
  with self.store.connect() as c:
   c.execute('BEGIN IMMEDIATE');version=c.execute('SELECT COALESCE(MAX(version),0)+1 FROM segment_clips WHERE segment_id=?',(sid,)).fetchone()[0];folder=Path(unit['path'])/('v'+str(version).zfill(2));folder.mkdir(parents=True,exist_ok=True);target=folder/'video.mp4';shutil.copy2(media['path'],target)
   c.execute('INSERT INTO segment_clips VALUES(?,?,?,?,?,?,0,?,?)',(cid,sid,version,mid,str(target),json.dumps(metadata),'',now))
  (folder/'manifest.json').write_text(json.dumps({'id':cid,'segmentId':sid,'code':unit['code'],'version':version,'mediaId':mid,'metadata':metadata,'reviewed':False},ensure_ascii=False,indent=2),encoding='utf-8')
  from pipeline.clip_library import archive_clip
  return archive_clip(self.store,self.clip(cid))
 def review_clip(self,cid,reviewed,note):
  self.clip(cid)
  if not isinstance(reviewed,bool):raise ValueError('审核状态无效')
  if reviewed and not str(note).strip():raise ValueError('请记录外观、动作与声音的审片结论')
  with self.store.connect() as c:c.execute('UPDATE segment_clips SET reviewed=?,review_note=? WHERE id=?',(int(reviewed),str(note)[:2000],cid))
  result=self.clip(cid);(Path(result['path']).parent/'manifest.json').write_text(json.dumps({k:v for k,v in result.items() if k!='path'},ensure_ascii=False,indent=2),encoding='utf-8')
  from pipeline.clip_library import archive_clip
  return archive_clip(self.store,result)
 def mix_payload(self,p):
  if p.get('libraryMix') is True:
   from pipeline.clip_library import ClipLibrary
   return ClipLibrary(self.store).mix_payload(p)
  plan=self.plan(p.get('planId',''))
  if p.get('productKey')!=plan['productKey']:raise ValueError('混剪商品与审核剧本不一致')
  rows=p.get('rows') or [];units={s['id']:s for s in plan['segments']}
  if len(rows)!=len(units) or {r.get('segmentId') for r in rows}!=set(units):raise ValueError('混剪必须使用本审核剧本的每个片段且不重复')
  kinds=[units[r['segmentId']]['kind'] for r in rows]
  if not re.fullmatch('H*S+C*',''.join(kinds)):raise ValueError('请保留卖点，钩子和收尾可选')
  shots=[];timepoint=0
  for row in rows:
   unit=units[row['segmentId']];clip=self.clip(row.get('clipId',''))
   if clip['segmentId']!=unit['id']:raise ValueError('视频属于其他商品或片段版本')
   if not clip['reviewed']:raise ValueError('存在未审片视频，先逐段审核')
   start=number(row.get('in',0));duration=number(row.get('duration',unit['duration']))
   if abs(duration-number(unit['duration']))>.02:raise ValueError('混剪时长改变了审核剧本，请回组合修改并重审')
   if start<0 or duration<=0 or start+duration>clip['metadata']['duration']+.04:raise ValueError('视频长度不足或裁剪越界，不循环补足')
   shots.append({'start':round(timepoint,3),'end':round(timepoint+duration,3),'mediaPath':clip['path'],'kind':'video','inPoint':start,'noLoop':True,'text':unit['text'] or '','title':unit['title'],'segmentId':unit['id'],'clipId':clip['id'],'clipVersion':clip['version'],'hasAudio':clip['metadata']['hasAudio']});timepoint+=duration
  if not math.isfinite(timepoint) or timepoint<=0:raise ValueError('混剪总时长必须为有效正数')
  return {'planId':plan['id'],'shots':shots,'plan':plan,'productKey':plan['productKey'],'keepClipAudio':bool(p.get('keepAudio')),'burnCaptions':bool(p.get('captions')),'captions':bool(p.get('captions'))}
 def output_file(self,pid,name):
  with self.store.connect() as c:r=c.execute('SELECT path FROM segment_plans WHERE id=?',(pid,)).fetchone()
  if not r:raise KeyError('剧本不存在')
  if name not in ('manifest.json','generation-package.zip'):raise ValueError('文件无效')
  return Path(r['path'])/name
