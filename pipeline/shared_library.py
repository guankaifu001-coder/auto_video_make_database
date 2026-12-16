"""Cross-project library with immutable ownership and explicit usage records."""
import json,time,re
from pipeline.workflow_store import Conflict
from pipeline.library_ownership import project_index,normalize_owner,signature
TYPES={'character','scene','product','style','reference'}
class SharedLibrary:
 def __init__(self,store):
  self.store=store
  with store.connect() as c:c.executescript('CREATE TABLE IF NOT EXISTS shared_asset_aliases(alias_id TEXT PRIMARY KEY,asset_id TEXT); CREATE TABLE IF NOT EXISTS shared_asset_owner_history(id INTEGER PRIMARY KEY AUTOINCREMENT,asset_id TEXT,before_owner TEXT,after_owner TEXT,updated REAL); CREATE TABLE IF NOT EXISTS shared_asset_edits(asset_id TEXT PRIMARY KEY,revision INTEGER,body TEXT,updated REAL); CREATE TABLE IF NOT EXISTS shared_asset_edit_history(asset_id TEXT,revision INTEGER,body TEXT,updated REAL,PRIMARY KEY(asset_id,revision)); CREATE TABLE IF NOT EXISTS shared_asset_trash(asset_id TEXT PRIMARY KEY,deleted REAL); CREATE TABLE IF NOT EXISTS shared_assets(id TEXT PRIMARY KEY,body TEXT,created REAL); CREATE TABLE IF NOT EXISTS shared_asset_usage(asset_id TEXT,project_id TEXT,body TEXT,updated REAL,PRIMARY KEY(asset_id,project_id));')
  self.repair_ownership()
 def repair_ownership(self):
  projects=project_index(self.store);changed=[]
  with self.store.connect() as c:
   rows=c.execute('SELECT id,body FROM shared_assets').fetchall()
   for row in rows:
    body=json.loads(row['body']);owner=normalize_owner(body,projects)
    if owner==body.get('owner'):continue
    c.execute('INSERT INTO shared_asset_owner_history(asset_id,before_owner,after_owner,updated) VALUES(?,?,?,?)',(row['id'],json.dumps(body.get('owner'),ensure_ascii=False),json.dumps(owner,ensure_ascii=False),time.time()))
    body['owner']=owner;c.execute('UPDATE shared_assets SET body=? WHERE id=?',(json.dumps(body,ensure_ascii=False,sort_keys=True),row['id']))
    edit=c.execute('SELECT body FROM shared_asset_edits WHERE asset_id=?',(row['id'],)).fetchone()
    if edit:
     edited=json.loads(edit['body']);edited['owner']=owner;c.execute('UPDATE shared_asset_edits SET body=? WHERE asset_id=?',(json.dumps(edited,ensure_ascii=False,sort_keys=True),row['id']))
    changed.append(row['id'])
  return changed
 def publish(self,assets):
  if not isinstance(assets,list) or len(assets)>5000:raise ValueError('每批最多5000项素材')
  records=[];projects=project_index(self.store)
  for a in assets:
   if not isinstance(a,dict) or a.get('type') not in TYPES or not re.fullmatch(r'LIB-[a-zA-Z0-9-]{1,100}',a.get('id','')):raise ValueError('素材编号或类型无效')
   if not a.get('title') or not isinstance(a.get('owner'),dict) or not a['owner'].get('projectId') or not a['owner'].get('projectName'):raise ValueError('素材必须标注所属项目')
   if a.get('status') not in ('pending','reviewed') or not isinstance(a.get('payload'),dict):raise ValueError('素材状态或内容无效')
   body={k:a[k] for k in ('id','type','subtype','title','owner','payload','status','originKey') if k in a};body['owner']=normalize_owner(body,projects);records.append((a['id'],json.dumps(body,ensure_ascii=False,sort_keys=True)))
  with self.store.connect() as c:
   signatures={}
   for existing in c.execute('SELECT id,body FROM shared_assets').fetchall():
    b=json.loads(existing['body']);b['owner']=normalize_owner(b,projects);signatures[signature(b)]=existing['id']
   for aid,raw in records:
    old=c.execute('SELECT body FROM shared_assets WHERE id=?',(aid,)).fetchone()
    if old:
     previous=json.loads(old['body']);previous['owner']=normalize_owner(previous,projects)
     if json.dumps(previous,ensure_ascii=False,sort_keys=True)!=raw:raise Conflict('素材内容或归属已变化，请保存为新版本，未覆盖原素材')
    sig=signature(json.loads(raw));canonical=signatures.get(sig)
    if not old and canonical and canonical!=aid:
     c.execute('INSERT OR REPLACE INTO shared_asset_aliases VALUES(?,?)',(aid,canonical));continue
    c.execute('INSERT OR IGNORE INTO shared_assets VALUES(?,?,?)',(aid,raw,time.time()));signatures[sig]=aid
  return {'published':len(records)}
 def list(self,include_deleted=False):
  self.repair_ownership()
  with self.store.connect() as c:
   rows=c.execute('SELECT a.*,t.deleted AS deleted_at,e.body AS edited_body,e.revision AS edit_revision FROM shared_assets a LEFT JOIN shared_asset_edits e ON e.asset_id=a.id LEFT JOIN shared_asset_trash t ON t.asset_id=a.id '+('' if include_deleted else 'WHERE t.asset_id IS NULL ')+'ORDER BY a.created DESC').fetchall();usage=c.execute('SELECT * FROM shared_asset_usage').fetchall()
  refs={}
  for u in usage:refs.setdefault(u['asset_id'],[]).append(json.loads(u['body']))
  return [{**json.loads(r['edited_body'] or r['body']),'revision':r['edit_revision'] or 1,'createdAt':r['created'],'deletedAt':r['deleted_at'],'usedBy':refs.get(r['id'],[])} for r in rows]
 def resolve(self,aid):
  with self.store.connect() as c:row=c.execute('SELECT asset_id FROM shared_asset_aliases WHERE alias_id=?',(aid,)).fetchone()
  return row['asset_id'] if row else aid
 def use(self,aid,owner):
  aid=self.resolve(aid)
  if not isinstance(owner,dict) or not owner.get('projectId') or not owner.get('projectName'):raise ValueError('引用需标注目标项目')
  with self.store.connect() as c:
   if not c.execute('SELECT 1 FROM shared_assets WHERE id=?',(aid,)).fetchone():raise KeyError('素材不存在')
   if c.execute('SELECT 1 FROM shared_asset_trash WHERE asset_id=?',(aid,)).fetchone():raise ValueError('素材已在回收站，请恢复后再引用')
   c.execute('INSERT INTO shared_asset_usage VALUES(?,?,?,?) ON CONFLICT(asset_id,project_id) DO UPDATE SET body=excluded.body,updated=excluded.updated',(aid,owner['projectId'],json.dumps(owner,ensure_ascii=False),time.time()))
  return {'referenced':True}

 def unuse(self,aid,owner):
  aid=self.resolve(aid)
  if not isinstance(owner,dict) or not owner.get('projectId'):raise ValueError('缺少引用项目')
  with self.store.connect() as c:c.execute('DELETE FROM shared_asset_usage WHERE asset_id=? AND project_id=?',(aid,owner['projectId']))
  return {'referenced':False}

 def trash(self,aid):
  aid=self.resolve(aid)
  with self.store.connect() as c:
   if not c.execute('SELECT 1 FROM shared_assets WHERE id=?',(aid,)).fetchone():raise KeyError('素材不存在')
   c.execute('INSERT OR IGNORE INTO shared_asset_trash VALUES(?,?)',(aid,time.time()))
  return {'deleted':True,'referencesPreserved':True}
 def restore(self,aid):
  aid=self.resolve(aid)
  with self.store.connect() as c:
   if not c.execute('SELECT 1 FROM shared_assets WHERE id=?',(aid,)).fetchone():raise KeyError('素材不存在')
   c.execute('DELETE FROM shared_asset_trash WHERE asset_id=?',(aid,))
  return {'restored':True}

 def edit(self,aid,changes,expected):
  aid=self.resolve(aid)
  if not isinstance(changes,dict) or set(changes)-{'title','description','mediaId','text'}:raise ValueError('只能修改名称、说明、片段原文或替换媒体；原归属保持不变')
  if any(not isinstance(v,str) for v in changes.values()):raise ValueError('修改字段须为文字')
  with self.store.connect() as c:
   c.execute('BEGIN IMMEDIATE')
   original=c.execute('SELECT body FROM shared_assets WHERE id=?',(aid,)).fetchone()
   if not original:raise KeyError('素材不存在')
   if c.execute('SELECT 1 FROM shared_asset_trash WHERE asset_id=?',(aid,)).fetchone():raise ValueError('请先恢复回收站素材再修改')
   old=c.execute('SELECT * FROM shared_asset_edits WHERE asset_id=?',(aid,)).fetchone();revision=old['revision'] if old else 1
   if expected!=revision:raise Conflict('素材已被修改，请刷新后再编辑；当前输入仍保留')
   body=json.loads(old['body'] if old else original['body'])
   if 'title' in changes:
    if not changes['title'].strip() or len(changes['title'])>512:raise ValueError('名称须为1至512个字符')
    body['title']=changes['title'].strip()
   if 'description' in changes:
    body['payload']['description']=changes['description']
    if body['payload'].get('asset'):body['payload']['asset']['visual']=changes['description']
   if 'text' in changes:
    if not body['payload'].get('asset'):raise ValueError('此素材没有拆解原文字段')
    body['payload']['asset']['text']=changes['text']
   if changes.get('mediaId'):
    media=self.store.media(changes['mediaId'])
    if not media['mime'].startswith(('image/','video/','audio/')):raise ValueError('不支持此媒体类型')
    if body['type']=='product' and not media['mime'].startswith('image/'):raise ValueError('产品图片只能替换为图片')
    if body['type']=='reference' and not body['payload'].get('asset') and not media['mime'].startswith('video/'):raise ValueError('爆款原视频只能替换为视频')
    if body['payload'].get('asset'):raise ValueError('拆解片段保留原片来源，请在来源视频处更新')
    previous={k:body['payload'][k] for k in ('url','images','mediaId','source','rights') if k in body['payload']}
    body['payload']['previousMedia']=previous;body['payload'].pop('rights',None);body['payload']['source']={'kind':'user_upload','title':media['name']}
    body['payload'].update(mediaId=media['id'],url='/api/media/'+media['id'],mediaType=media['mime'])
    if body['type']=='product':body['payload']['images']=['/api/media/'+media['id']]
   body['status']='pending'
   if body['payload'].get('asset'):body['payload']['asset'].update(confirmed=False,rev=body['payload']['asset'].get('rev',1)+1)
   now=time.time();c.execute('INSERT OR IGNORE INTO shared_asset_edit_history VALUES(?,?,?,?)',(aid,revision,old['body'] if old else original['body'],now))
   c.execute('INSERT INTO shared_asset_edits VALUES(?,?,?,?) ON CONFLICT(asset_id) DO UPDATE SET revision=excluded.revision,body=excluded.body,updated=excluded.updated',(aid,revision+1,json.dumps(body,ensure_ascii=False,sort_keys=True),now))
  return {'updated':True,'revision':revision+1,'referencesPreserved':True}
