"""Durable local workflow state; per-operation connections make LAN threads safe."""
import hashlib,json,sqlite3,time,uuid
from contextlib import contextmanager
from pathlib import Path
class Conflict(ValueError):pass
class WorkflowStore:
 def __init__(self,root,job_table="jobs"):
  if job_table not in ("jobs","jobs_v4"):raise ValueError("不支持的任务队列版本")
  self.job_table=job_table
  self.root=Path(root);self.root.mkdir(parents=True,exist_ok=True);self.db=self.root/'workflow.sqlite3'
  with self.connect() as c:
   c.executescript(f'''CREATE TABLE IF NOT EXISTS {self.job_table}(id TEXT PRIMARY KEY,kind TEXT,status TEXT,payload TEXT,result TEXT,partial TEXT,error TEXT,created REAL,updated REAL,idempotency TEXT UNIQUE,fingerprint TEXT,cancel INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,kind TEXT,status TEXT,payload TEXT,result TEXT,partial TEXT,error TEXT,created REAL,updated REAL,idempotency TEXT UNIQUE,fingerprint TEXT,cancel INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS pending_reference(url TEXT PRIMARY KEY, jid TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reference_cache(url TEXT PRIMARY KEY, analysis TEXT NOT NULL, raw TEXT, updated REAL);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,revision INTEGER,state TEXT,updated REAL);
CREATE TABLE IF NOT EXISTS project_history(id TEXT,revision INTEGER,state TEXT,updated REAL,PRIMARY KEY(id,revision));
CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,name TEXT,mime TEXT,size INTEGER,path TEXT,created REAL);''')
 @contextmanager
 def connect(self):
  c=sqlite3.connect(self.db,timeout=20);c.row_factory=sqlite3.Row
  try:
   with c:yield c
  finally:c.close()
 def _job(self,row):
  if not row:return None
  d=dict(row)
  for k in ['payload','result','partial']:d[k]=json.loads(d[k] or '{}')
  return d
 def create_job(self,kind,payload,key=None):
  raw=json.dumps(payload,ensure_ascii=False,sort_keys=True);fingerprint=hashlib.sha256((kind+raw).encode()).hexdigest();now=time.time()
  with self.connect() as c:
   c.execute('BEGIN IMMEDIATE')
   if key:
    row=c.execute(f'SELECT * FROM {self.job_table} WHERE idempotency=?',(key,)).fetchone()
    if row:
     if row['fingerprint']!=fingerprint:raise Conflict('该提交编号对应不同输入，请重新提交')
     return self._job(row)
   jid=uuid.uuid4().hex;c.execute(f'INSERT INTO {self.job_table}(id,kind,status,payload,result,partial,error,created,updated,idempotency,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?)',(jid,kind,'queued',raw,'{}','{}','',now,now,key,fingerprint))
  return self.get_job(jid)
 def get_job(self,jid):
  with self.connect() as c:row=c.execute(f'SELECT * FROM {self.job_table} WHERE id=?',(jid,)).fetchone()
  if not row and self.job_table!='jobs':
   with self.connect() as c:row=c.execute('SELECT * FROM jobs WHERE id=?',(jid,)).fetchone()
  if not row:raise KeyError('任务不存在')
  return self._job(row)
 def list_jobs(self):
  with self.connect() as c:
   rows=list(c.execute(f'SELECT * FROM {self.job_table} ORDER BY created DESC LIMIT 100'))
   if self.job_table!='jobs':rows+=list(c.execute('SELECT * FROM jobs ORDER BY created DESC LIMIT 100'))
  return [self._job(r) for r in sorted(rows,key=lambda r:r['created'],reverse=True)[:100]]
 def mark_waiting(self,url,jid):
  with self.connect() as c:c.execute('INSERT OR REPLACE INTO pending_reference VALUES(?,?)',(url,jid))
 def end_wait(self,url,jid):
  with self.connect() as c:c.execute('DELETE FROM pending_reference WHERE url=? AND jid=?',(url,jid))
 def is_waiting_for(self,url,jid):
  with self.connect() as c:
   return bool(c.execute(f"""SELECT 1 FROM pending_reference p JOIN {self.job_table} j ON j.id=p.jid
    WHERE p.url=? AND p.jid<>? AND j.cancel=0 AND j.status IN ('waiting_reply','running')""",(url,jid)).fetchone())
 def cache_reference(self,url,analysis,raw):
  with self.connect() as c:
   c.execute('DELETE FROM pending_reference WHERE url=?',(url,))
   c.execute("INSERT OR REPLACE INTO reference_cache VALUES(?,?,?,?)",(url,json.dumps(analysis,ensure_ascii=False),raw,time.time()))
 def cached_reference(self,url):
  with self.connect() as c:
   row=c.execute('SELECT * FROM reference_cache WHERE url=?',(url,)).fetchone()
  return {'analysis':json.loads(row['analysis']),'raw':row['raw']} if row else None
 def batch_records(self):
  # Never ship model transcripts with a queue refresh. Include active jobs even in a long queue.
  with self.connect() as c:
   rows = [dict(row) for row in c.execute(f"""SELECT id,status,error,created,updated,
    json_extract(payload,'$.product.name') name,json_extract(payload,'$.product.asin') asin,
    json_extract(payload,'$.product.market') market,json_extract(payload,'$.retryOf') retryOf,
    json_extract(payload,'$.provider') provider,json_extract(payload,'$.videoApi.model') apiModel, json_extract(payload,'$.items[0].videoId') firstVideo, json_array_length(payload,'$.items') total,ifnull(json_extract(partial,'$.completed'),0) completed,
    json_extract(partial,'$.message') message,json_extract(partial,'$.submittedAt') submittedAt,json_extract(partial,'$.projectId') projectId,
    json_extract(partial,'$.count') count, json_extract(partial,'$.reused') reused,
    (SELECT json_group_object(json_extract(v.value,'$.videoId'), json_array_length(v.value,'$.analysis.segments'))
     FROM json_each(partial,'$.videos') AS v WHERE json_extract(v.value,'$.ok')=1
     AND json_extract(v.value,'$.videoId') IS NOT NULL AND json_array_length(v.value,'$.analysis.segments')>0) videoCounts
    FROM {self.job_table} WHERE kind='catalog_batch' ORDER BY created DESC""")]
   for row in rows:
    row['videoCounts'] = json.loads(row['videoCounts'] or '{}')
   return rows
 def claim_next(self,scope=None):
  with self.connect() as c:
   c.execute('BEGIN IMMEDIATE')
   clause=" AND kind='catalog_batch'" if scope=='catalog' else (" AND kind!='catalog_batch'" if scope=='default' else '')
   if scope=='catalog':
    clause+=f""" AND NOT EXISTS (SELECT 1 FROM {self.job_table} other
     WHERE other.kind='catalog_batch' AND other.status='running'
     AND json_extract(other.payload,'$.product.asin')=json_extract({self.job_table}.payload,'$.product.asin')
     AND json_extract(other.payload,'$.product.market')=json_extract({self.job_table}.payload,'$.product.market'))"""
   due="status='queued'"
   if scope=='catalog':
    due=f"(status='queued' OR (status='waiting_reply' AND updated<{time.time()-12}))"
   elif scope=='default':
    due=f"(status='queued' OR (kind='grok_photos' AND status='waiting_reply' AND updated<{time.time()-12}))"
   row=c.execute(f"SELECT * FROM {self.job_table} WHERE {due} AND cancel=0{clause} ORDER BY CASE WHEN status='waiting_reply' THEN updated ELSE created END,id LIMIT 1").fetchone()
   if not row:return None
   c.execute(f"UPDATE {self.job_table} SET status='running',updated=? WHERE id=?",(time.time(),row['id']))
  return self.get_job(row['id'])
 def update_job(self,jid,**values):
  allowed={'status','result','partial','error'};values={k:json.dumps(v,ensure_ascii=False) if k in ('result','partial') else v for k,v in values.items() if k in allowed};values['updated']=time.time()
  with self.connect() as c:c.execute(f'UPDATE {self.job_table} SET '+','.join(k+'=?' for k in values)+' WHERE id=?',(*values.values(),jid))
 def defer_reply(self,jid):
  with self.connect() as c:
   c.execute(f"UPDATE {self.job_table} SET status=CASE WHEN cancel=1 THEN 'cancelled' ELSE 'waiting_reply' END,updated=? WHERE id=? AND status='running'",(time.time(),jid))
 def cancel_job(self,jid):
  self.get_job(jid)
  with self.connect() as c:c.execute(f"UPDATE {self.job_table} SET cancel=1,status=CASE WHEN status IN ('queued','waiting_reply') THEN 'cancelled' ELSE status END,updated=? WHERE id=?",(time.time(),jid))
  return self.get_job(jid)
 def retry_job(self,jid,*,confirmed_api=False):
  job=self.get_job(jid)
  if job['status'] in ('queued','running','waiting_reply'):raise Conflict('任务仍在进行，不能重复运行')
  payload=dict(job['payload']);results=job['result'].get('results') or job['partial'].get('results') or []
  if job['kind']=='catalog_batch':
   if job['status']=='done':raise Conflict('该商品已完成，无需重试')
   if payload.get('videoApi') and not confirmed_api:raise Conflict('视频 API 需要重新确认，不能自动重试')
   payload.pop('oneRequest',None)
   payload['retryOf']=jid;return self.create_job(job['kind'],payload,'catalog-retry-'+jid)
  if payload.get('items') and results:
   done={r.get('sourceId') or r.get('url') for r in results if r.get('ok')};payload['items']=[i for i in payload['items'] if (i.get('sourceId') or i.get('url')) not in done]
   if not payload['items']:raise Conflict('所有项目已完成，无需重试')
  payload['retryOf']=jid;return self.create_job(job['kind'],payload)
 def recover_interrupted(self):
  with self.connect() as c:
   c.execute(f"UPDATE {self.job_table} SET status='waiting_reply' WHERE kind IN ('catalog_batch','grok_photos') AND status='running' AND cancel=0 AND json_extract(partial,'$.submittedAt') IS NOT NULL")
   c.execute(f"UPDATE {self.job_table} SET status='interrupted',error='服务重启，中断的任务可按失败项重试',updated=? WHERE status='running'",(time.time(),))
 def save_project(self,pid,state,expected):
  raw=json.dumps(state,ensure_ascii=False);now=time.time()
  with self.connect() as c:
   c.execute('BEGIN IMMEDIATE');old=c.execute('SELECT * FROM projects WHERE id=?',(pid,)).fetchone();rev=old['revision'] if old else 0
   if expected!=rev:raise Conflict('共享项目已被另一台电脑更新，请先读取最新版本；本机编辑仍保留')
   if old:c.execute('INSERT OR IGNORE INTO project_history VALUES(?,?,?,?)',(pid,rev,old['state'],now))
   c.execute('INSERT INTO projects VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,state=excluded.state,updated=excluded.updated',(pid,rev+1,raw,now))
  return self.get_project(pid)
 def get_project(self,pid):
  with self.connect() as c:row=c.execute('SELECT * FROM projects WHERE id=?',(pid,)).fetchone()
  if not row:raise KeyError('共享项目不存在')
  return {**dict(row),'state':json.loads(row['state'])}
 def list_projects(self):
  with self.connect() as c:rows=c.execute('SELECT * FROM projects ORDER BY updated DESC').fetchall()
  return [{'id':r['id'],'revision':r['revision'],'name':json.loads(r['state']).get('batch') or json.loads(r['state']).get('name') or r['id'],'updated':r['updated']} for r in rows]
 def add_media(self,name,mime,data):
  mid=hashlib.sha256(data).hexdigest();folder=self.root/'media';folder.mkdir(exist_ok=True);path=folder/mid
  if not path.exists():path.write_bytes(data)
  with self.connect() as c:c.execute('INSERT OR IGNORE INTO media VALUES(?,?,?,?,?,?)',(mid,name,mime,len(data),str(path),time.time()))
  return {'id':mid,'name':name,'mime':mime,'size':len(data),'url':'/api/media/'+mid}
 def media(self,mid):
  with self.connect() as c:row=c.execute('SELECT * FROM media WHERE id=?',(mid,)).fetchone()
  if not row:raise KeyError('媒体不存在')
  return dict(row)
