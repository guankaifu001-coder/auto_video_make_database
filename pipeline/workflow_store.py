"""Durable local workflow state; per-operation connections make LAN threads safe."""
import hashlib,json,sqlite3,time,uuid
from contextlib import contextmanager
from pathlib import Path
class Conflict(ValueError):pass
class WorkflowStore:
 def __init__(self,root):
  self.root=Path(root);self.root.mkdir(parents=True,exist_ok=True);self.db=self.root/'workflow.sqlite3'
  with self.connect() as c:
   c.executescript('''CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,kind TEXT,status TEXT,payload TEXT,result TEXT,partial TEXT,error TEXT,created REAL,updated REAL,idempotency TEXT UNIQUE,fingerprint TEXT,cancel INTEGER DEFAULT 0);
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
    row=c.execute('SELECT * FROM jobs WHERE idempotency=?',(key,)).fetchone()
    if row:
     if row['fingerprint']!=fingerprint:raise Conflict('该提交编号对应不同输入，请重新提交')
     return self._job(row)
   jid=uuid.uuid4().hex;c.execute('INSERT INTO jobs(id,kind,status,payload,result,partial,error,created,updated,idempotency,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?)',(jid,kind,'queued',raw,'{}','{}','',now,now,key,fingerprint))
  return self.get_job(jid)
 def get_job(self,jid):
  with self.connect() as c:row=c.execute('SELECT * FROM jobs WHERE id=?',(jid,)).fetchone()
  if not row:raise KeyError('任务不存在')
  return self._job(row)
 def list_jobs(self):
  with self.connect() as c:return [self._job(r) for r in c.execute('SELECT * FROM jobs ORDER BY created DESC LIMIT 100')]
 def claim_next(self):
  with self.connect() as c:
   c.execute('BEGIN IMMEDIATE');row=c.execute("SELECT * FROM jobs WHERE status='queued' AND cancel=0 ORDER BY created,id LIMIT 1").fetchone()
   if not row:return None
   c.execute("UPDATE jobs SET status='running',updated=? WHERE id=?",(time.time(),row['id']))
  return self.get_job(row['id'])
 def update_job(self,jid,**values):
  allowed={'status','result','partial','error'};values={k:json.dumps(v,ensure_ascii=False) if k in ('result','partial') else v for k,v in values.items() if k in allowed};values['updated']=time.time()
  with self.connect() as c:c.execute('UPDATE jobs SET '+','.join(k+'=?' for k in values)+' WHERE id=?',(*values.values(),jid))
 def cancel_job(self,jid):
  self.get_job(jid)
  with self.connect() as c:c.execute("UPDATE jobs SET cancel=1,status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END,updated=? WHERE id=?",(time.time(),jid))
  return self.get_job(jid)
 def retry_job(self,jid):
  job=self.get_job(jid)
  if job['status'] in ('queued','running'):raise Conflict('任务仍在进行，不能重复运行')
  payload=dict(job['payload']);results=job['result'].get('results') or job['partial'].get('results') or []
  if payload.get('items') and results:
   done={r.get('sourceId') or r.get('url') for r in results if r.get('ok')};payload['items']=[i for i in payload['items'] if (i.get('sourceId') or i.get('url')) not in done]
   if not payload['items']:raise Conflict('所有项目已完成，无需重试')
  payload['retryOf']=jid;return self.create_job(job['kind'],payload)
 def recover_interrupted(self):
  with self.connect() as c:c.execute("UPDATE jobs SET status='interrupted',error='服务重启，中断的任务可按失败项重试',updated=? WHERE status='running'",(time.time(),))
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
